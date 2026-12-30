import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  FlatList,
  PanResponder,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useAudioPlayer } from 'expo-audio';
import LottieView from 'lottie-react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { MaterialIcons, MaterialCommunityIcons } from '@expo/vector-icons';
import { t, MIN_TOUCH_TARGET } from '../../constants';
import {
  BRUSH_SIZES,
  COLORS,
  RAINBOW,
  RAINBOW_STOPS,
  STAMPS,
  STAMP_KEYS,
  STAMP_SCALE,
} from '../../constants/coloring';
import {
  CATEGORY_COLORS,
  PALETTE as THEME,
  RADIUS,
} from '../../constants/theme';
import { animalList, iconScaleStyle } from '../animals/animal.list';
import { useGameProgress } from '../../contexts/game-progress.context';
import { useBackToMenu } from '../../utils/navigation';
import { useCreativeStar } from '../../utils/use-creative-star';
import { StarToast } from '../utility/feedback-overlays.component';
import { FitText } from '../utility/fit-text.component';
import { playClip, releasePlayer, playVoice } from '../../utils/sound';
import { EVENTS, track } from '../../utils/analytics';
import { tapFeedback } from '../../utils/haptics';
import { useResponsive } from '../../utils/use-responsive';
import { BouncyButton } from '../utility/bouncy-button.component';
import { GameScreen } from '../utility/game-screen.component';
import { useInstructionPrompt } from '../../utils/use-instruction-prompt';

const TRAY_ITEM_SIZE = 56;
// How strongly the animal shows through while coloring.
const REFERENCE_OPACITY = 0.18;
const COLOR_COLUMNS = Array.from(
  { length: Math.ceil(COLORS.length / 2) },
  (_, i) => COLORS.slice(i * 2, i * 2 + 2)
);
// One shared array, so an empty page does not re-render the artwork.
const NO_STROKES = [];
const PAINT_OUTLINE = 'rgba(10, 61, 98, 0.35)';
const STROKE_WIDTH = 14;

// How close (canvas px) an eraser pass has to come to a stroke's own points
// to delete it. Also doubles as the live eraser-preview's own stroke width,
// so what's drawn on screen while erasing matches what will actually be
// touched.
const ERASE_THRESHOLD = 26;

// How far (canvas px) the finger has to travel while erasing before the
// next live erase check runs. Erasing on every single move event would
// mean a context update (and a real re-render) that often - this keeps
// strokes disappearing smoothly as the eraser passes over them without
// checking far more often than the finger could possibly have reached a
// new stroke.
const ERASE_LIVE_THROTTLE = 14;

/** `points` (plain {x,y} pairs, in canvas-local coordinates) to an SVG path
 * string - identical in spirit to trace-letter.game.component.jsx's
 * `pathD` reduce, just without that file's "move" flag since every call
 * here is already one single continuous stroke. */
const toPathD = points =>
  points.length === 1
    ? // A single tap: a hair-length line, which round caps draw as a dot.
      `M ${points[0].x} ${points[0].y} L ${points[0].x + 0.1} ${points[0].y}`
    : points.reduce(
        (acc, p, i) =>
          acc + (i === 0 ? `M ${p.x} ${p.y} ` : `L ${p.x} ${p.y} `),
        ''
      );

const STAMPS_BY_KEY = Object.fromEntries(STAMPS.map(s => [s.key, s]));

/**
 * The square the faint reference animal is drawn in: as large as the canvas
 * allows and centered, since the Lottie uses `contain`. New strokes are saved
 * relative to this square (see `addColorStroke`'s `unit` flag), so they stay
 * on the animal when the canvas changes shape - rotating the device used to
 * leave a finished drawing floating off to one side of it.
 */
const drawingFrame = ({ width, height }) => {
  const size = Math.min(width, height);
  return { x: (width - size) / 2, y: (height - size) / 2, size };
};

/** A saved stroke in canvas pixels, whichever units it was saved in. */
const strokeOnScreen = (stroke, frame) =>
  stroke.unit
    ? {
        points: stroke.points.map(p => ({
          x: frame.x + p.x * frame.size,
          y: frame.y + p.y * frame.size,
        })),
        width: stroke.width * frame.size,
      }
    : { points: stroke.points, width: stroke.width || STROKE_WIDTH };

/** The rainbow paints: one sweeping across the canvas for lines, one that
 * fits inside each stamp. */
function RainbowDefs({ size }) {
  const stops = RAINBOW_STOPS.map((color, i) => (
    <Stop
      key={color}
      offset={i / (RAINBOW_STOPS.length - 1)}
      stopColor={color}
    />
  ));
  return (
    <Defs>
      {/* In canvas units: a flat line has no height of its own to spread a
          gradient over, and would not be drawn at all. */}
      <LinearGradient
        id="rainbowLine"
        gradientUnits="userSpaceOnUse"
        x1="0"
        y1="0"
        x2={size.width || 1}
        y2={size.height || 1}
      >
        {stops}
      </LinearGradient>
      <LinearGradient id="rainbowStamp" x1="0" y1="0" x2="1" y2="1">
        {stops}
      </LinearGradient>
    </Defs>
  );
}

const paintFor = (color, stamp) =>
  color === RAINBOW ? `url(#${stamp ? 'rainbowStamp' : 'rainbowLine'})` : color;

/**
 * Everything already painted. Memoized so that picking a color or a tool does
 * not rebuild every saved line.
 */
const Artwork = memo(function Artwork({ strokes, frame }) {
  return strokes.map((stroke, i) => {
    const { points, width } = strokeOnScreen(stroke, frame);
    const stamp = STAMPS_BY_KEY[stroke.stamp];
    if (stamp) {
      const size = width * STAMP_SCALE;
      return (
        <Path
          key={i}
          d={stamp.path}
          fill={paintFor(stroke.color, true)}
          stroke={PAINT_OUTLINE}
          strokeWidth={3}
          transform={`translate(${points[0].x - size / 2} ${
            points[0].y - size / 2
          }) scale(${size / 100})`}
        />
      );
    }
    return (
      <Path
        key={i}
        d={toPathD(points)}
        stroke={paintFor(stroke.color)}
        strokeWidth={width}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    );
  });
});

/**
 * The animals to choose from. Memoized and virtualized: it holds two dozen
 * Lottie views, far too many to mount or re-render for every color change.
 */
const AnimalTray = memo(function AnimalTray({
  animalId,
  coloredIds,
  itemSize,
  currentLanguage,
  onSelect,
}) {
  const lottieRefs = useRef({});

  const renderItem = ({ item: a }) => {
    const name = currentLanguage === 'en' ? a.name : a.spanish_name;
    const colored = coloredIds.includes(a.id);
    return (
      <BouncyButton
        style={[
          styles.trayItemWrapper,
          a.id === animalId && styles.trayItemActive,
        ]}
        onPress={() => {
          onSelect(a);
          // Only the tapped thumbnail moves.
          lottieRefs.current[a.id]?.play();
        }}
        accessible
        accessibilityRole="button"
        accessibilityState={{ selected: a.id === animalId }}
        accessibilityLabel={t(
          currentLanguage,
          colored ? 'a11yColoredAnimal' : 'a11yColoringAnimal',
          { animal: name }
        )}
      >
        <LottieView
          ref={r => {
            lottieRefs.current[a.id] = r;
          }}
          autoPlay={false}
          loop={false}
          resizeMode="contain"
          source={a.animation_path}
          style={[{ width: itemSize, height: itemSize }, iconScaleStyle(a)]}
        />
        {colored && (
          <View style={styles.coloredMark}>
            <MaterialIcons name="brush" size={14} color={THEME.ink} />
          </View>
        )}
      </BouncyButton>
    );
  };

  return (
    <FlatList
      horizontal
      data={animalList}
      extraData={`${animalId}|${coloredIds.join()}|${currentLanguage}`}
      keyExtractor={a => a.id}
      renderItem={renderItem}
      initialNumToRender={7}
      windowSize={5}
      showsHorizontalScrollIndicator={false}
      style={[styles.tray, { maxHeight: itemSize + 24 }]}
      contentContainerStyle={styles.trayContent}
    />
  );
});

/** One labelled button in the tool row. */
function ToolButton({
  label,
  a11yLabel,
  selected,
  disabled,
  onPress,
  children,
}) {
  return (
    // The wrapper takes an equal share of the row; BouncyButton on its own
    // only grows as wide as its label.
    <View style={styles.toolSlot}>
      <BouncyButton
        style={[styles.toolButton, disabled && styles.disabled]}
        onPress={onPress}
        hitSlop={6}
        accessible
        accessibilityRole="button"
        accessibilityState={{ selected: !!selected, disabled: !!disabled }}
        accessibilityLabel={a11yLabel}
      >
        {/* Fill on a sibling: Android clips text in a pressable view that has
          both a border radius and a fill. */}
        <View
          style={[styles.toolFill, selected && styles.toolFillSelected]}
          importantForAccessibility="no"
        />
        <View style={styles.toolIcon}>{children}</View>
        <FitText
          font="body"
          style={styles.toolText}
          maxLines={1}
          minScale={0.7}
        >
          {label}
        </FitText>
      </BouncyButton>
    </View>
  );
}

export default function ColoringGame({
  currentLanguage,
  setCurrentLanguage,
  onBackToMenu,
  onNextGame,
}) {
  const { isLandscape, scale } = useResponsive();
  // Spoken once when the mode opens; tapping the instruction replays it.
  const { replay: replayInstruction } = useInstructionPrompt(
    'coloring',
    currentLanguage
  );
  const {
    coloring,
    addColorStroke,
    undoLastStroke,
    eraseStrokesNear,
    clearColorPage,
    markAnimalMet,
  } = useGameProgress();

  const soundPlayer = useAudioPlayer(null);
  const voicePlayer = useAudioPlayer(null);
  const voiceTimer = useRef(null);
  const [animalId, setAnimalId] = useState(animalList[0].id);
  const animal = useMemo(
    () => animalList.find(a => a.id === animalId) || animalList[0],
    [animalId]
  );

  const [activeColor, setActiveColor] = useState('#E74C3C');
  const [brushWidth, setBrushWidth] = useState(BRUSH_SIZES[1].width);
  // 'brush', 'stamp' or 'eraser'.
  const [tool, setTool] = useState('brush');
  const [stampKey, setStampKey] = useState(STAMP_KEYS[0]);
  // "Look": shows the animal in its real colors, to copy from.
  const [peeking, setPeeking] = useState(false);
  const isErasing = tool === 'eraser';
  const stamping = tool === 'stamp';
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const frame = useMemo(() => drawingFrame(canvasSize), [canvasSize]);
  // Latest-ref for the PanResponder, built once - see activeColorRef below.
  const frameRef = useRef(frame);
  useEffect(() => {
    frameRef.current = frame;
  }, [frame]);
  const handleCanvasLayout = useCallback(e => {
    const { width, height } = e.nativeEvent.layout;
    setCanvasSize({ width, height });
  }, []);

  // The in-progress stroke is driven almost entirely outside React state.
  // `isDrawing` only mounts/unmounts the live-preview Path (one render at
  // the start and end of a stroke); while a gesture is in progress, its
  // `d` is pushed straight to the native view via setNativeProps on every
  // move event instead of through setState - going through React/setState
  // on every touch-move re-rendered this whole screen (strokes already
  // drawn, the 24-item tray, the palette) dozens of times a second, which
  // is what made a line visibly lag behind the finger. See livePathRef.
  const [isDrawing, setIsDrawing] = useState(false);
  // The live Path's `d` at the moment it mounts - just the single starting
  // point, read from state (not the ref) because React forbids reading a
  // ref's value during render. Every point after this one updates the
  // native node directly via setNativeProps instead.
  const [startD, setStartD] = useState('');
  const currentPointsRef = useRef([]);
  const livePathRef = useRef(null);
  // Where the canvas sits on screen, learned from the first touch of each
  // stroke. Later points use the screen position minus this: `locationX`
  // switches to whatever view the finger is currently over (the Look button,
  // say), which made a line jump to the far corner.
  const originRef = useRef({ x: 0, y: 0 });
  // Throttles live erasing - see ERASE_LIVE_THROTTLE.
  const lastErasePointRef = useRef(null);
  // Latest-ref set so the PanResponder (built once below) always commits
  // against whatever's on screen *at release time*, not whichever was
  // active when the responder was created - same reasoning as the
  // latest-ref dance in build-scene.game.component.jsx's DraggableItem.
  const activeColorRef = useRef(activeColor);
  useEffect(() => {
    activeColorRef.current = activeColor;
  }, [activeColor]);
  const brushWidthRef = useRef(brushWidth);
  useEffect(() => {
    brushWidthRef.current = brushWidth;
  }, [brushWidth]);
  const toolRef = useRef(tool);
  useEffect(() => {
    toolRef.current = tool;
  }, [tool]);
  const stampKeyRef = useRef(stampKey);
  useEffect(() => {
    stampKeyRef.current = stampKey;
  }, [stampKey]);
  const animalIdRef = useRef(animalId);
  useEffect(() => {
    animalIdRef.current = animalId;
  }, [animalId]);

  useEffect(() => {
    const hasAnyPage = Object.keys(coloring.pages).length > 0;
    track(hasAnyPage ? EVENTS.GAME_RESUMED : EVENTS.GAME_STARTED, {
      game: 'coloring',
    });
    // Fires once per visit to the screen, not once per stroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      releasePlayer(soundPlayer);
      releasePlayer(voicePlayer);
      if (voiceTimer.current) clearTimeout(voiceTimer.current);
    };
  }, [soundPlayer, voicePlayer]);

  const playAnimal = useCallback(
    a => {
      if (!a.sound) return;
      playClip(soundPlayer, a.sound);
      if (voiceTimer.current) clearTimeout(voiceTimer.current);
      voiceTimer.current = setTimeout(() => {
        playVoice(
          voicePlayer,
          currentLanguage === 'en' ? a.voice : a.spanish_voice
        );
      }, 1000);
    },
    [soundPlayer, voicePlayer, currentLanguage]
  );

  // Finishes a stroke: commits paint (addColorStroke) or does a final
  // erase pass over the whole gesture as a safety net for anything the
  // throttled live erasing in onPanResponderMove below might have missed.
  const finishStroke = useCallback(() => {
    const points = currentPointsRef.current;
    if (points.length > 0) {
      const f = frameRef.current;
      if (toolRef.current === 'eraser') {
        eraseStrokesNear(animalIdRef.current, points, ERASE_THRESHOLD, f);
      } else if (f.size > 0) {
        const stamp =
          toolRef.current === 'stamp' ? stampKeyRef.current : undefined;
        // A stamp lands where the finger lifts, so it can be slid into place.
        const used = stamp ? points.slice(-1) : points;
        if (stamp) tapFeedback();
        addColorStroke(
          animalIdRef.current,
          activeColorRef.current,
          used.map(p => ({
            x: (p.x - f.x) / f.size,
            y: (p.y - f.y) / f.size,
          })),
          brushWidthRef.current / f.size,
          true,
          stamp
        );
      }
    }
    currentPointsRef.current = [];
    lastErasePointRef.current = null;
    setIsDrawing(false);
  }, [addColorStroke, eraseStrokesNear]);

  // Latest-ref so the PanResponder (built once below) always commits
  // against the current animal/color, not whichever was active when it was
  // created - same "latest ref" dance build-scene.game.component.jsx's
  // DraggableItem uses for its onTap/onDragStart/etc. callbacks.
  const finishStrokeRef = useRef(finishStroke);
  useEffect(() => {
    finishStrokeRef.current = finishStroke;
  }, [finishStroke]);

  const [panResponder, setPanResponder] = useState(null);
  useEffect(() => {
    setPanResponder(
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onPanResponderGrant: evt => {
          const { locationX, locationY, pageX, pageY } = evt.nativeEvent;
          originRef.current = { x: pageX - locationX, y: pageY - locationY };
          const point = { x: locationX, y: locationY };
          currentPointsRef.current = [point];
          // Mounts the live-preview Path for this gesture, starting at
          // this first point - every point after this one is pushed via
          // setNativeProps in onPanResponderMove instead.
          setStartD(toPathD([point]));
          setIsDrawing(toolRef.current !== 'stamp');
          setPeeking(false);
          if (toolRef.current === 'eraser') {
            lastErasePointRef.current = point;
            eraseStrokesNear(
              animalIdRef.current,
              [point],
              ERASE_THRESHOLD,
              frameRef.current
            );
          }
        },
        onPanResponderMove: evt => {
          const { pageX, pageY } = evt.nativeEvent;
          const point = {
            x: pageX - originRef.current.x,
            y: pageY - originRef.current.y,
          };
          currentPointsRef.current = [...currentPointsRef.current, point];
          // Bypasses React/setState entirely for the hot path - pushing a
          // new `d` straight to the native SVG node every move event, so
          // the line tracks the finger with no render-driven lag.
          livePathRef.current?.setNativeProps({
            d: toPathD(currentPointsRef.current),
          });
          if (toolRef.current === 'eraser') {
            const last = lastErasePointRef.current;
            if (
              !last ||
              Math.hypot(point.x - last.x, point.y - last.y) >=
                ERASE_LIVE_THROTTLE
            ) {
              lastErasePointRef.current = point;
              eraseStrokesNear(
                animalIdRef.current,
                [point],
                ERASE_THRESHOLD,
                frameRef.current
              );
            }
          }
        },
        onPanResponderRelease: () => finishStrokeRef.current(),
        onPanResponderTerminate: () => finishStrokeRef.current(),
      })
    );
    // Built once per mount - the latest-refs above are what keep its
    // callbacks fresh, not recreating it. eraseStrokesNear is stable
    // (useCallback with an empty dep array in the context), safe to close
    // over directly rather than through a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectAnimal = useCallback(
    a => {
      tapFeedback();
      setAnimalId(a.id);
      markAnimalMet(a.id, 'coloring');
      playAnimal(a);
      setPeeking(false);
    },
    [markAnimalMet, playAnimal]
  );

  const handleSelectColor = useCallback(color => {
    tapFeedback();
    setActiveColor(color);
    // Picking a color means "paint with this", so it puts the eraser away.
    setTool(prev => (prev === 'eraser' ? 'brush' : prev));
  }, []);

  const handleSelectTool = useCallback(next => {
    tapFeedback();
    setTool(next);
  }, []);

  // The first tap picks the stamp; tapping it again changes the shape.
  const handleStamp = useCallback(() => {
    tapFeedback();
    if (toolRef.current !== 'stamp') {
      setTool('stamp');
      return;
    }
    setStampKey(
      prev => STAMP_KEYS[(STAMP_KEYS.indexOf(prev) + 1) % STAMP_KEYS.length]
    );
  }, []);

  const handleCycleSize = useCallback(() => {
    tapFeedback();
    setBrushWidth(prev => {
      const i = BRUSH_SIZES.findIndex(s => s.width === prev);
      return BRUSH_SIZES[(i + 1) % BRUSH_SIZES.length].width;
    });
  }, []);

  const handleTogglePeek = useCallback(() => {
    tapFeedback();
    setPeeking(prev => !prev);
  }, []);

  const strokes = coloring.pages[animalId]?.strokes || NO_STROKES;
  const coloredIds = useMemo(
    () =>
      Object.keys(coloring.pages).filter(
        id => coloring.pages[id].strokes.length > 0
      ),
    [coloring.pages]
  );
  // A first star once a page has real colour on it.
  const starToast = useCreativeStar('coloring', strokes.length >= 6);

  const handleUndo = useCallback(() => {
    if (strokes.length === 0) return;
    tapFeedback();
    undoLastStroke(animalId);
  }, [undoLastStroke, animalId, strokes.length]);

  const handleReset = useCallback(() => {
    track(EVENTS.GAME_RESET, { game: 'coloring' });
    clearColorPage(animalId);
  }, [clearColorPage, animalId]);

  const handleBackToMenu = useCallback(() => {
    tapFeedback();
    onBackToMenu();
  }, [onBackToMenu]);

  useBackToMenu(handleBackToMenu);

  const handleNextGame = useCallback(() => {
    tapFeedback();
    onNextGame();
  }, [onNextGame]);

  const animalName =
    currentLanguage === 'en' ? animal.name : animal.spanish_name;

  const trayItemSize = Math.round(TRAY_ITEM_SIZE * scale);

  const stamp = STAMPS_BY_KEY[stampKey];
  const sizeEntry =
    BRUSH_SIZES.find(s => s.width === brushWidth) || BRUSH_SIZES[1];
  // The size dot is drawn smaller than the real brush so the largest fits.
  const sizeDot = Math.round(8 + brushWidth * 0.6);

  const canvas = (
    <View style={styles.canvasWrap}>
      <View
        style={styles.canvas}
        onLayout={handleCanvasLayout}
        {...(panResponder ? panResponder.panHandlers : {})}
        accessible={true}
        accessibilityLabel={t(currentLanguage, 'a11yColoringCanvas', {
          animal: animalName,
        })}
      >
        {frame.size > 0 && (
          <LottieView
            autoPlay={false}
            loop={false}
            resizeMode="contain"
            source={animal.animation_path}
            style={[
              styles.reference,
              {
                left: frame.x,
                top: frame.y,
                width: frame.size,
                height: frame.size,
                opacity: peeking ? 1 : REFERENCE_OPACITY,
              },
            ]}
            pointerEvents="none"
          />
        )}
        <Svg
          width={canvasSize.width}
          height={canvasSize.height}
          style={[StyleSheet.absoluteFill, peeking && styles.artworkHidden]}
        >
          <RainbowDefs size={canvasSize} />
          <Artwork strokes={strokes} frame={frame} />
          {isDrawing && (
            <Path
              ref={livePathRef}
              // Only the starting point at mount time - every point
              // after this is pushed straight to the native node via
              // setNativeProps in onPanResponderMove, not through this
              // prop, so re-renders don't gate how fast the line grows.
              d={startD}
              stroke={isErasing ? '#999999' : paintFor(activeColor)}
              strokeWidth={isErasing ? ERASE_THRESHOLD : brushWidth}
              strokeDasharray={isErasing ? '2,10' : undefined}
              strokeOpacity={isErasing ? 0.5 : 1}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          )}
        </Svg>
      </View>
      {/* Siblings of the canvas, so tapping them never paints. Up here
          rather than in the tool row, which has no room for a fifth label
          on a small phone in Spanish. */}
      <View style={styles.undoWrap} pointerEvents="box-none">
        <ToolButton
          label={t(currentLanguage, 'undoShort')}
          a11yLabel={t(currentLanguage, 'a11yUndo')}
          disabled={strokes.length === 0}
          onPress={handleUndo}
        >
          <MaterialIcons name="undo" size={24} color={THEME.ink} />
        </ToolButton>
      </View>
      <View style={styles.peekWrap} pointerEvents="box-none">
        <ToolButton
          label={t(currentLanguage, 'peekShort')}
          a11yLabel={t(currentLanguage, 'a11yPeek')}
          selected={peeking}
          onPress={handleTogglePeek}
        >
          <MaterialIcons name="visibility" size={24} color={THEME.ink} />
        </ToolButton>
      </View>
    </View>
  );

  const toolRow = (
    <View style={styles.toolRow}>
      <ToolButton
        label={t(currentLanguage, 'brushShort')}
        a11yLabel={t(currentLanguage, 'a11yBrush')}
        selected={tool === 'brush'}
        onPress={() => handleSelectTool('brush')}
      >
        <MaterialIcons name="brush" size={24} color={THEME.ink} />
      </ToolButton>
      <ToolButton
        label={t(currentLanguage, stamp.nameKey)}
        a11yLabel={t(currentLanguage, 'a11yStamp', {
          shape: t(currentLanguage, stamp.nameKey),
        })}
        selected={stamping}
        onPress={handleStamp}
      >
        <MaterialCommunityIcons name={stamp.icon} size={26} color={THEME.ink} />
      </ToolButton>
      <ToolButton
        label={t(currentLanguage, 'sizeShort')}
        a11yLabel={t(currentLanguage, 'a11yBrushSize', {
          size: t(currentLanguage, sizeEntry.key),
        })}
        onPress={handleCycleSize}
      >
        <View
          style={{
            width: sizeDot,
            height: sizeDot,
            borderRadius: sizeDot / 2,
            backgroundColor: THEME.ink,
          }}
        />
      </ToolButton>
      <ToolButton
        label={t(currentLanguage, 'eraserShort')}
        a11yLabel={t(currentLanguage, 'a11yEraser')}
        selected={isErasing}
        onPress={() => handleSelectTool('eraser')}
      >
        <MaterialCommunityIcons name="eraser" size={24} color={THEME.ink} />
      </ToolButton>
    </View>
  );

  const swatch = ({ color, nameKey }) => {
    const selected = !isErasing && activeColor === color;
    return (
      <BouncyButton
        key={color}
        style={[
          styles.swatch,
          color !== RAINBOW && { backgroundColor: color },
          selected && styles.swatchActive,
        ]}
        onPress={() => handleSelectColor(color)}
        hitSlop={8}
        accessible
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={t(currentLanguage, 'a11yColorSwatch', {
          color: t(currentLanguage, nameKey),
        })}
      >
        {color === RAINBOW && (
          <View style={styles.rainbowSwatch} pointerEvents="none">
            {RAINBOW_STOPS.map(stripe => (
              <View
                key={stripe}
                style={[styles.rainbowStripe, { backgroundColor: stripe }]}
              />
            ))}
          </View>
        )}
        {/* A check, not just a ring, so the chosen color is unmistakable. */}
        {selected && (
          <View style={styles.swatchCheck}>
            <MaterialIcons name="check" size={20} color={THEME.ink} />
          </View>
        )}
      </BouncyButton>
    );
  };

  const tray = (
    <AnimalTray
      animalId={animalId}
      coloredIds={coloredIds}
      itemSize={trayItemSize}
      currentLanguage={currentLanguage}
      onSelect={handleSelectAnimal}
    />
  );

  return (
    <GameScreen
      currentLanguage={currentLanguage}
      setCurrentLanguage={setCurrentLanguage}
      onHome={handleBackToMenu}
      onNextGame={handleNextGame}
      onReset={handleReset}
      resetLabelKey="a11yClearPage"
      resetConfirmLabelKey="a11yClearPageConfirm"
      resetVisibleLabelKey="clearShort"
      instruction={t(currentLanguage, 'modeColoringDescription')}
      onReplayInstruction={replayInstruction}
      overlay={
        <StarToast visible={starToast} currentLanguage={currentLanguage} />
      }
    >
      {/* Portrait: tools stacked under the canvas. Landscape: tools in a
          side panel so the canvas keeps the full height. */}
      {isLandscape ? (
        <View style={styles.landscape}>
          {canvas}
          {/* Scrolls, so a very short screen can still reach every tool. */}
          <ScrollView
            style={styles.sidePanel}
            contentContainerStyle={styles.sidePanelContent}
            showsVerticalScrollIndicator={false}
          >
            {toolRow}
            <View style={styles.paletteWrap}>{COLORS.map(swatch)}</View>
            {tray}
          </ScrollView>
        </View>
      ) : (
        <View style={styles.portrait}>
          {canvas}
          {toolRow}
          {/* Two rows that scroll sideways: twice as many colors in view
              without taking much more height from the drawing. */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.paletteScroll}
            contentContainerStyle={styles.palette}
          >
            {COLOR_COLUMNS.map(column => (
              <View key={column[0].color} style={styles.paletteColumn}>
                {column.map(swatch)}
              </View>
            ))}
          </ScrollView>
          {tray}
        </View>
      )}
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  portrait: {
    flex: 1,
    gap: 10,
  },
  landscape: {
    flex: 1,
    flexDirection: 'row',
    gap: 16,
  },
  sidePanel: {
    width: '46%',
    maxWidth: 460,
    flexGrow: 0,
  },
  sidePanelContent: {
    justifyContent: 'center',
    flexGrow: 1,
    gap: 12,
  },
  canvasWrap: {
    flex: 1,
  },
  canvas: {
    flex: 1,
    backgroundColor: THEME.white,
    borderRadius: RADIUS.md,
    borderWidth: 4,
    borderColor: CATEGORY_COLORS.create.ring,
    overflow: 'hidden',
  },
  reference: {
    position: 'absolute',
  },
  artworkHidden: {
    opacity: 0.12,
  },
  undoWrap: {
    position: 'absolute',
    top: 10,
    left: 10,
    width: 76,
  },
  peekWrap: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 76,
  },
  disabled: {
    opacity: 0.4,
  },
  toolRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'stretch',
    // The established 16dp floor between adjacent controls.
    gap: 16,
  },
  toolSlot: {
    flex: 1,
    maxWidth: 84,
  },
  toolButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: MIN_TOUCH_TARGET + 8,
    minWidth: MIN_TOUCH_TARGET,
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  toolFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: THEME.white,
    borderRadius: RADIUS.sm,
    borderWidth: 2,
    borderColor: THEME.creamDeep,
  },
  toolFillSelected: {
    backgroundColor: THEME.goldSoft,
    borderWidth: 4,
    borderColor: THEME.ink,
  },
  toolIcon: {
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolText: {
    fontSize: 14,
    color: THEME.ink,
  },
  paletteScroll: {
    flexGrow: 0,
  },
  palette: {
    flexDirection: 'row',
    gap: 16,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  paletteColumn: {
    gap: 16,
  },
  paletteWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 16,
  },
  swatch: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: MIN_TOUCH_TARGET / 2,
    borderWidth: 2,
    borderColor: THEME.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchActive: {
    borderWidth: 4,
    borderColor: THEME.ink,
  },
  rainbowSwatch: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: MIN_TOUCH_TARGET / 2,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  rainbowStripe: {
    flex: 1,
  },
  swatchCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: THEME.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coloredMark: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: THEME.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tray: {
    flexGrow: 0,
  },
  trayContent: {
    paddingHorizontal: 4,
    alignItems: 'center',
    gap: 12,
  },
  trayItemWrapper: {
    backgroundColor: THEME.white,
    borderRadius: RADIUS.sm,
    borderWidth: 3,
    borderColor: CATEGORY_COLORS.create.fill,
    padding: 4,
  },
  trayItemActive: {
    borderColor: CATEGORY_COLORS.create.ring,
  },
});
