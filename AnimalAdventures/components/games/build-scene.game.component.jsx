import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useAudioPlayer } from 'expo-audio';
import LottieView from 'lottie-react-native';
import { t, MIN_TOUCH_TARGET } from '../../constants';
import { SCENE_BACKGROUNDS } from '../../constants/scenes';
import { MaterialIcons } from '@expo/vector-icons';
import { BouncyButton } from '../utility/bouncy-button.component';
import { FitText } from '../utility/fit-text.component';
import { CATEGORY_COLORS, PALETTE, RADIUS } from '../../constants/theme';
import { useResponsive } from '../../utils/use-responsive';
import { animalList, iconScaleStyle, sceneScale } from '../animals/animal.list';
import { sceneryList } from '../scenery/scenery.list';
import { useGameProgress } from '../../contexts/game-progress.context';
import { useBackToMenu } from '../../utils/navigation';
import { useCreativeStar } from '../../utils/use-creative-star';
import { StarToast } from '../utility/feedback-overlays.component';
import { playClip, releasePlayer, playVoice } from '../../utils/sound';
import { EVENTS, track } from '../../utils/analytics';
import { tapFeedback, successFeedback } from '../../utils/haptics';
import { GameScreen } from '../utility/game-screen.component';
import { useInstructionPrompt } from '../../utils/use-instruction-prompt';

const TRAY_ITEM_SIZE = 64;
const PLACED_ITEM_SIZE = 80;

// Both sizes grow with the device scale, so animals are not specks on an
// iPad scene.
const placedSizeFor = (item, scale = 1) =>
  PLACED_ITEM_SIZE * scale * (sceneScale[item.id] ?? 1);
// How far a touch has to travel before a placed animal's release counts as
// a drag rather than a tap.
const TAP_SLOP = 6;

// Where tapped items land, as fractions of the scene: spread across so
// repeated taps fan out. Sky things (clouds, the sun) stay in the sky.
const SPOT_XS = [0.18, 0.5, 0.82, 0.34, 0.66, 0.1, 0.9, 0.42, 0.58];
const SKY_IDS = ['cloud', 'sun'];
const nextSpot = (count, kind, id) => {
  const x = SPOT_XS[count % SPOT_XS.length];
  const row = Math.floor(count / SPOT_XS.length) % 2;
  if (SKY_IDS.includes(id)) return { x, y: row ? 0.28 : 0.16 };
  if (kind === 'animal') return { x, y: row ? 0.62 : 0.76 };
  return { x, y: row ? 0.38 : 0.5 };
};

/**
 * One draggable item - an animal or a scenery object, either a tray
 * thumbnail (the source) or an instance already placed in the scene. It
 * owns only gesture *recognition* (tap vs drag, and for tray items,
 * vertical-vs-horizontal so a tray swipe can still scroll); it does not
 * animate its own visual position.
 *
 * That split matters: a tray item lives inside the tray's horizontally
 * scrolling container, which clips its content to its own bounds the moment
 * something moves outside them - exactly what a drag needs to do to reach
 * the scene above it. Animating the item in place made it invisible for the
 * whole drag (it only reappeared on release, once the drop had already been
 * decided). The fix is reporting raw screen coordinates up to the parent,
 * which renders a single ghost at the screen's root - a sibling of the tray
 * and scene, not a child of either, so nothing clips it.
 */
function DraggableItem({
  item,
  currentLanguage,
  size,
  isPlaced,
  left,
  top,
  hidden,
  onTap,
  onDragStart,
  onDragMove,
  onDragEnd,
}) {
  const [panResponder, setPanResponder] = useState(null);
  const movedRef = useRef(false);

  // Latest-ref dance so the responder's callbacks (created once below) never
  // close over stale props from an earlier render - same reasoning as
  // scheduleEvaluateRef in trace-letter.game.component.jsx.
  const onTapRef = useRef(onTap);
  const onDragStartRef = useRef(onDragStart);
  const onDragMoveRef = useRef(onDragMove);
  const onDragEndRef = useRef(onDragEnd);
  useEffect(() => {
    onTapRef.current = onTap;
    onDragStartRef.current = onDragStart;
    onDragMoveRef.current = onDragMove;
    onDragEndRef.current = onDragEnd;
  }, [onTap, onDragStart, onDragMove, onDragEnd]);

  useEffect(() => {
    setPanResponder(
      PanResponder.create(
        isPlaced
          ? {
              onStartShouldSetPanResponder: () => true,
              onStartShouldSetPanResponderCapture: () => true,
              onPanResponderTerminationRequest: () => false,
              onPanResponderGrant: evt => {
                movedRef.current = false;
                onDragStartRef.current?.(
                  evt.nativeEvent.pageX,
                  evt.nativeEvent.pageY
                );
              },
              onPanResponderMove: (evt, gestureState) => {
                if (
                  Math.abs(gestureState.dx) > TAP_SLOP ||
                  Math.abs(gestureState.dy) > TAP_SLOP
                ) {
                  movedRef.current = true;
                }
                onDragMoveRef.current?.(
                  evt.nativeEvent.pageX,
                  evt.nativeEvent.pageY
                );
              },
              onPanResponderRelease: evt => {
                onDragEndRef.current?.(
                  evt.nativeEvent.pageX,
                  evt.nativeEvent.pageY,
                  movedRef.current
                );
                if (!movedRef.current) onTapRef.current?.();
              },
              onPanResponderTerminate: evt => {
                onDragEndRef.current?.(
                  evt.nativeEvent.pageX,
                  evt.nativeEvent.pageY,
                  false
                );
              },
            }
          : {
              // Only claims a gesture that's clearly more vertical than
              // horizontal, so a swipe meant to scroll the tray is declined
              // here and falls through to the tray's own ScrollView - the
              // same "let the more specific gesture lose gracefully" trick
              // trace-letter.game.component.jsx uses for its canvas vs its
              // parent ScrollView.
              onMoveShouldSetPanResponder: (evt, gestureState) =>
                Math.abs(gestureState.dy) > Math.abs(gestureState.dx) + 4,
              onMoveShouldSetPanResponderCapture: (evt, gestureState) =>
                Math.abs(gestureState.dy) > Math.abs(gestureState.dx) + 4,
              // Once the drag has started, don't let the tray's ScrollView
              // steal it mid-gesture - that cancelled the drag and lost the
              // animal.
              onPanResponderTerminationRequest: () => false,
              onPanResponderGrant: evt => {
                onDragStartRef.current?.(
                  evt.nativeEvent.pageX,
                  evt.nativeEvent.pageY
                );
              },
              onPanResponderMove: evt => {
                onDragMoveRef.current?.(
                  evt.nativeEvent.pageX,
                  evt.nativeEvent.pageY
                );
              },
              onPanResponderRelease: evt => {
                onDragEndRef.current?.(
                  evt.nativeEvent.pageX,
                  evt.nativeEvent.pageY,
                  true
                );
              },
              onPanResponderTerminate: evt => {
                onDragEndRef.current?.(
                  evt.nativeEvent.pageX,
                  evt.nativeEvent.pageY,
                  false
                );
              },
            }
      )
    );
    // Built once per mount - the latest-ref pair above is what keeps its
    // callbacks fresh, not recreating it.
  }, [isPlaced]);

  if (!panResponder) return null;

  const name = currentLanguage === 'en' ? item.name : item.spanish_name;

  const art = (
    <LottieView
      autoPlay={false}
      loop={false}
      autoSize={false}
      resizeMode="contain"
      source={item.animation_path}
      style={[{ width: size, height: size }, iconScaleStyle(item)]}
    />
  );

  return (
    <View
      {...panResponder.panHandlers}
      accessible={true}
      accessibilityRole="button"
      // A screen reader's double-tap is not a touch, so it needs its own
      // way to add a tray item to the scene.
      onAccessibilityTap={isPlaced ? undefined : onTap}
      accessibilityLabel={t(
        currentLanguage,
        isPlaced ? 'a11yPlacedAnimal' : 'a11yTrayAnimal',
        { animal: name }
      )}
      style={[
        { width: size, height: size, opacity: hidden ? 0 : 1 },
        isPlaced && { position: 'absolute', left, top },
      ]}
    >
      {isPlaced ? (
        art
      ) : (
        // A tap adds the item to the scene, so dragging is never the only
        // way to play. A vertical drag still wins (see the pan responder
        // above) and a sideways swipe still scrolls the tray.
        <Pressable
          onPress={onTap}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
        >
          {art}
        </Pressable>
      )}
    </View>
  );
}

// `ambientEnabled` is intentionally not accepted here - the floating-bubble
// effect (see ambient-background.component.js) is designed for a uniform
// full-bleed background, not this screen's boxed sky/ground diorama. Mixing
// them produced stray circle fragments clipped against the scene's rounded
// border on a real device.
export default function BuildSceneGame({
  currentLanguage,
  setCurrentLanguage,
  onBackToMenu,
  onNextGame,
}) {
  const { scale } = useResponsive();
  const traySize = Math.round(TRAY_ITEM_SIZE * scale);
  // Spoken once when the mode opens; tapping the instruction replays it.
  const { replay: replayInstruction } = useInstructionPrompt(
    'buildScene',
    currentLanguage
  );
  const {
    scene,
    addPlacedItem,
    movePlacedItem,
    removePlacedItem,
    resetScene,
    nextSceneBackground,
    markAnimalMet,
  } = useGameProgress();
  const place =
    SCENE_BACKGROUNDS.find(b => b.key === scene.background) ||
    SCENE_BACKGROUNDS[0];
  const handleNextPlace = useCallback(() => {
    tapFeedback();
    nextSceneBackground();
  }, [nextSceneBackground]);

  // A first star once the scene has a handful of things in it.
  const starToast = useCreativeStar('buildScene', scene.placed.length >= 5);

  const soundPlayer = useAudioPlayer(null);
  const voicePlayer = useAudioPlayer(null);
  const voiceTimer = useRef(null);

  const sceneRef = useRef(null);
  const scenePageRef = useRef({ x: 0, y: 0 });
  const [sceneSize, setSceneSize] = useState({ width: 0, height: 0 });

  // The single drag ghost, rendered at the root (see DraggableItem's own
  // comment for why). `ghostPan` drives its position directly via Animated,
  // not React state, so a finger moving at 60fps doesn't re-render the
  // screen on every frame - only `drag` itself (which item/size to show,
  // and which original to hide) changes on a real render.
  const [ghostPan] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  const [drag, setDrag] = useState(null); // { key, item, size } | null

  useEffect(() => {
    track(scene.placed.length > 0 ? EVENTS.GAME_RESUMED : EVENTS.GAME_STARTED, {
      game: 'buildScene',
    });
    // Fires once per visit to the screen, not once per placement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      releasePlayer(soundPlayer);
      releasePlayer(voicePlayer);
      if (voiceTimer.current) clearTimeout(voiceTimer.current);
    };
  }, [soundPlayer, voicePlayer]);

  // Scenery has no sound/voice of its own (it's set dressing, not something
  // to learn a name or sound for - see scenery.list.js) - this is a no-op
  // for those rather than every call site needing to check first.
  const playAnimal = useCallback(
    animal => {
      if (!animal.sound) return;
      playClip(soundPlayer, animal.sound);
      if (voiceTimer.current) clearTimeout(voiceTimer.current);
      voiceTimer.current = setTimeout(() => {
        playVoice(
          voicePlayer,
          currentLanguage === 'en' ? animal.voice : animal.spanish_voice
        );
      }, 1000);
    },
    [soundPlayer, voicePlayer, currentLanguage]
  );

  const handleSceneLayout = useCallback(e => {
    const { width, height } = e.nativeEvent.layout;
    setSceneSize({ width, height });
    sceneRef.current?.measureInWindow((x, y) => {
      scenePageRef.current = { x, y };
    });
  }, []);

  /**
   * Translate an absolute screen drop point into a 0-1 position within the
   * scene, or null if the drop landed outside it. Normalized rather than
   * pixel-based so a saved scene still makes sense after a rotation or on a
   * different screen size.
   */
  const resolveDrop = useCallback(
    (pageX, pageY) => {
      const { x: sx, y: sy } = scenePageRef.current;
      const { width, height } = sceneSize;
      if (width === 0 || height === 0) return null;
      const localX = pageX - sx;
      const localY = pageY - sy;
      if (localX < 0 || localX > width || localY < 0 || localY > height) {
        return null;
      }
      return { x: localX / width, y: localY / height };
    },
    [sceneSize]
  );

  const beginDrag = useCallback(
    (key, item, size, pageX, pageY) => {
      // Re-measured on every drag rather than trusted from the last layout:
      // a rotation or header change can move the scene on screen without
      // resizing it, which would make drops land offset from the finger.
      sceneRef.current?.measureInWindow((x, y) => {
        scenePageRef.current = { x, y };
      });
      ghostPan.setValue({ x: pageX - size / 2, y: pageY - size / 2 });
      setDrag({ key, item, size });
    },
    [ghostPan]
  );

  const moveDrag = useCallback(
    (pageX, pageY) => {
      setDrag(current => {
        if (!current) return current;
        ghostPan.setValue({
          x: pageX - current.size / 2,
          y: pageY - current.size / 2,
        });
        return current;
      });
    },
    [ghostPan]
  );

  const handleTrayDragEnd = useCallback(
    (item, kind, pageX, pageY, moved) => {
      setDrag(null);
      if (!moved) return;
      const pos = resolveDrop(pageX, pageY);
      if (!pos) return;
      tapFeedback();
      successFeedback();
      addPlacedItem(item.id, kind, pos.x, pos.y);
      if (kind === 'animal') {
        markAnimalMet(item.id, 'buildScene');
        playAnimal(item);
      }
    },
    [resolveDrop, addPlacedItem, markAnimalMet, playAnimal]
  );

  // Tapping a tray item drops it onto a free-looking spot, so a child who
  // cannot drag (or a screen-reader user) can still build a scene. Spots
  // fan out across the ground, so repeated taps do not stack on one point.
  const handleTrayTap = useCallback(
    (item, kind) => {
      tapFeedback();
      successFeedback();
      const spot = nextSpot(scene.placed.length, kind, item.id);
      addPlacedItem(item.id, kind, spot.x, spot.y);
      if (kind === 'animal') {
        markAnimalMet(item.id, 'buildScene');
        playAnimal(item);
      }
    },
    [scene.placed.length, addPlacedItem, markAnimalMet, playAnimal]
  );

  const handlePlacedDragEnd = useCallback(
    (instanceId, pageX, pageY, moved) => {
      setDrag(null);
      if (!moved) return;
      const pos = resolveDrop(pageX, pageY);
      if (pos) {
        movePlacedItem(instanceId, pos.x, pos.y);
      } else {
        tapFeedback();
        removePlacedItem(instanceId);
      }
    },
    [resolveDrop, movePlacedItem, removePlacedItem]
  );

  const handlePlacedTap = useCallback(
    item => {
      tapFeedback();
      playAnimal(item);
    },
    [playAnimal]
  );

  const handleReset = useCallback(() => {
    track(EVENTS.GAME_RESET, { game: 'buildScene' });
    resetScene();
  }, [resetScene]);

  const handleBackToMenu = useCallback(() => {
    tapFeedback();
    onBackToMenu();
  }, [onBackToMenu]);

  useBackToMenu(handleBackToMenu);

  const handleNextGame = useCallback(() => {
    tapFeedback();
    onNextGame();
  }, [onNextGame]);

  const animalsById = useMemo(() => {
    const lookup = {};
    animalList.forEach(a => {
      lookup[a.id] = a;
    });
    return lookup;
  }, []);

  const sceneryById = useMemo(() => {
    const lookup = {};
    sceneryList.forEach(s => {
      lookup[s.id] = s;
    });
    return lookup;
  }, []);

  return (
    <GameScreen
      currentLanguage={currentLanguage}
      setCurrentLanguage={setCurrentLanguage}
      onHome={handleBackToMenu}
      onNextGame={handleNextGame}
      onReset={handleReset}
      resetLabelKey="a11yClearScene"
      resetConfirmLabelKey="a11yClearSceneConfirm"
      resetVisibleLabelKey="clearShort"
      instruction={t(currentLanguage, 'buildSceneEmptyHint')}
      onReplayInstruction={replayInstruction}
      overlay={
        <>
          <StarToast visible={starToast} currentLanguage={currentLanguage} />
          {/* The drag ghost - a direct child of the root view, not of the scene
              or the tray, so neither's clipping touches it. See DraggableItem's
              comment for why this exists. */}
          {drag && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.ghost,
                {
                  width: drag.size,
                  height: drag.size,
                  transform: ghostPan.getTranslateTransform(),
                },
              ]}
            >
              <LottieView
                autoPlay={false}
                loop={false}
                autoSize={false}
                resizeMode="contain"
                source={drag.item.animation_path}
                style={[
                  { width: drag.size, height: drag.size },
                  iconScaleStyle(drag.item),
                ]}
              />
            </Animated.View>
          )}
        </>
      }
    >
      <View style={styles.layout}>
        <View style={styles.sceneWrap}>
          <View
            ref={sceneRef}
            onLayout={handleSceneLayout}
            style={styles.scene}
            // Only one opaque accessible element while empty (announcing the
            // drop zone + hint) - once animals are placed, each one needs its
            // own independent accessibility label, which a single `accessible`
            // container here would otherwise swallow.
            accessible={scene.placed.length === 0}
            accessibilityLabel={t(currentLanguage, 'a11ySceneDropZone')}
          >
            <View style={[styles.sky, { backgroundColor: place.sky }]} />
            <View style={[styles.ground, { backgroundColor: place.ground }]} />

            {scene.placed.map(p => {
              const item =
                p.kind === 'scenery'
                  ? sceneryById[p.itemId]
                  : animalsById[p.itemId];
              if (!item) return null;
              return (
                <DraggableItem
                  key={p.instanceId}
                  item={item}
                  currentLanguage={currentLanguage}
                  size={placedSizeFor(item, scale)}
                  isPlaced
                  left={p.x * sceneSize.width - placedSizeFor(item, scale) / 2}
                  top={p.y * sceneSize.height - placedSizeFor(item, scale) / 2}
                  hidden={drag?.key === p.instanceId}
                  onTap={() => handlePlacedTap(item)}
                  onDragStart={(pageX, pageY) =>
                    beginDrag(
                      p.instanceId,
                      item,
                      placedSizeFor(item, scale),
                      pageX,
                      pageY
                    )
                  }
                  onDragMove={moveDrag}
                  onDragEnd={(pageX, pageY, moved) =>
                    handlePlacedDragEnd(p.instanceId, pageX, pageY, moved)
                  }
                />
              );
            })}
          </View>
          {/* A sibling of the scene, so it is its own button for a screen
              reader and a touch on it never grabs an animal. */}
          <View style={styles.placeWrap}>
            <BouncyButton
              style={styles.placeButton}
              onPress={handleNextPlace}
              accessible
              accessibilityRole="button"
              accessibilityLabel={t(currentLanguage, 'a11yChangePlace', {
                place: t(currentLanguage, place.nameKey),
              })}
            >
              <View style={styles.placeFill} importantForAccessibility="no" />
              <MaterialIcons name="landscape" size={26} color={PALETTE.ink} />
              <FitText
                font="body"
                style={styles.placeText}
                maxLines={1}
                minScale={0.8}
              >
                {t(currentLanguage, place.nameKey)}
              </FitText>
            </BouncyButton>
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          scrollEnabled={!drag}
          style={[styles.tray, { maxHeight: traySize + 24 }]}
          contentContainerStyle={styles.trayContent}
        >
          {animalList.map(animal => (
            <View key={animal.id} style={styles.trayItemWrapper}>
              <DraggableItem
                item={animal}
                currentLanguage={currentLanguage}
                size={traySize}
                isPlaced={false}
                onTap={() => handleTrayTap(animal, 'animal')}
                hidden={drag?.key === `tray-animal-${animal.id}`}
                onDragStart={(pageX, pageY) =>
                  beginDrag(
                    `tray-animal-${animal.id}`,
                    animal,
                    placedSizeFor(animal, scale),
                    pageX,
                    pageY
                  )
                }
                onDragMove={moveDrag}
                onDragEnd={(pageX, pageY, moved) =>
                  handleTrayDragEnd(animal, 'animal', pageX, pageY, moved)
                }
              />
            </View>
          ))}

          {/* A thin divider rather than a second tray row - scenery is a
              smaller, secondary set, and a second horizontally-scrolling bar
              would cost vertical space the scene area needs more. */}
          <View style={styles.trayDivider} />

          {sceneryList.map(scenery => (
            <View
              key={scenery.id}
              style={[styles.trayItemWrapper, styles.scenerySlot]}
            >
              <DraggableItem
                item={scenery}
                currentLanguage={currentLanguage}
                size={traySize}
                isPlaced={false}
                onTap={() => handleTrayTap(scenery, 'scenery')}
                hidden={drag?.key === `tray-scenery-${scenery.id}`}
                onDragStart={(pageX, pageY) =>
                  beginDrag(
                    `tray-scenery-${scenery.id}`,
                    scenery,
                    placedSizeFor(scenery, scale),
                    pageX,
                    pageY
                  )
                }
                onDragMove={moveDrag}
                onDragEnd={(pageX, pageY, moved) =>
                  handleTrayDragEnd(scenery, 'scenery', pageX, pageY, moved)
                }
              />
            </View>
          ))}
        </ScrollView>
      </View>
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  layout: {
    flex: 1,
    gap: 12,
  },
  sceneWrap: {
    flex: 1,
  },
  // Positioned by a wrapper: BouncyButton styles its inner view only.
  placeWrap: {
    position: 'absolute',
    top: 12,
    right: 12,
  },
  placeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: 14,
  },
  placeFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: PALETTE.white,
    borderRadius: RADIUS.pill,
    borderWidth: 3,
    borderColor: PALETTE.gold,
  },
  placeText: {
    fontSize: 16,
    color: PALETTE.ink,
  },
  scene: {
    flex: 1,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    borderWidth: 4,
    borderColor: CATEGORY_COLORS.create.ring,
  },
  sky: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '65%',
  },
  ground: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '35%',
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
    backgroundColor: PALETTE.white,
    borderRadius: RADIUS.sm,
    borderWidth: 3,
    borderColor: CATEGORY_COLORS.create.fill,
    padding: 4,
  },
  // Scenery art includes a white cloud, which vanishes on a white tile -
  // the same sky blue as the scene keeps every piece visible.
  scenerySlot: {
    backgroundColor: '#CFE8F8',
  },
  trayDivider: {
    width: 3,
    alignSelf: 'stretch',
    marginVertical: 4,
    backgroundColor: CATEGORY_COLORS.create.ring,
    borderRadius: 2,
  },
  ghost: {
    position: 'absolute',
    top: 0,
    left: 0,
    // Above everything, so a drag in progress is never visually
    // interrupted.
    zIndex: 100,
    elevation: 20,
  },
});
