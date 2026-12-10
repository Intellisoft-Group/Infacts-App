import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../haptics.dart';
import '../tokens.dart';
import 'flip_physics.dart';

/// Imperative handle for a [FlipCardStack].
class FlipCardController extends ChangeNotifier {
  _FlipCardStackState? _state;

  int get index => _state?._index ?? 0;
  bool get isAnimating => _state?._anim.isAnimating ?? false;

  /// Flip forward to the next card (620 ms).
  void next() => _state?._flipProgrammatically(1);

  /// Flip back to the previous card (620 ms).
  void previous() => _state?._flipProgrammatically(-1);

  /// Jump (no animation) to [i].
  void jumpTo(int i) => _state?._jumpTo(i);

  /// Brief partial flip peek (bottom flap lifts, then settles) — scroll hint.
  Future<void> playScrollHint() async => _state?._playScrollHint();
}

/// A vertical stack of cards that turn over the centre line like a notepad.
///
/// Swipe up for the next card, down for the previous one. Physics are fixed
/// by the design tokens - see [FlipPhysics]:
///
///  * 338 px of drag = 180 degrees
///  * complete past 90 degrees, or on a flick faster than 0.35 px/ms
///  * 620 ms settle on cubic-bezier(.33, 0, .2, 1)
///  * perspective 1400 px, front darkens to 50%, back lightens from 50%
///
/// While idle only the current card is built (fully interactive). During a
/// drag/animation the card is split into two halves around the centre line.
class FlipCardStack extends StatefulWidget {
  const FlipCardStack({
    super.key,
    required this.itemCount,
    required this.itemBuilder,
    this.initialIndex = 0,
    this.onIndexChanged,
    this.onCommit,
    this.controller,
    this.enabled = true,
    this.enableHaptics = true,
  }) : assert(itemCount >= 0);

  final int itemCount;
  final IndexedWidgetBuilder itemBuilder;
  final int initialIndex;

  /// Fired after a completing flip lands on the new index.
  final ValueChanged<int>? onIndexChanged;

  /// Fired when a completing settle to 180° starts, with the **target** index.
  /// Use for chrome that should animate in parallel with the flip (e.g. ad full-bleed).
  final ValueChanged<int>? onCommit;
  final FlipCardController? controller;
  final bool enabled;
  final bool enableHaptics;

  @override
  State<FlipCardStack> createState() => _FlipCardStackState();
}

class _FlipCardStackState extends State<FlipCardStack>
    with SingleTickerProviderStateMixin {
  late final AnimationController _anim = AnimationController(
    vsync: this,
    duration: InfactsFlip.duration,
  );

  late int _index = widget.initialIndex.clamp(
    0,
    math.max(0, widget.itemCount - 1),
  );
  int _dir = 0; // +1 forward (swipe up), -1 backward (swipe down), 0 idle
  double _angle = 0; // 0..180 degrees, unsigned
  double _dragPx = 0; // signed vertical drag since start
  bool _crossedHalf = false;

  double _from = 0;
  double _to = 0;
  bool _completing = false;
  bool _hintPeek = false;
  Completer<void>? _hintDone;

  @override
  void initState() {
    super.initState();
    widget.controller?._state = this;
    _anim.addListener(_onTick);
    _anim.addStatusListener(_onStatus);
  }

  @override
  void didUpdateWidget(FlipCardStack old) {
    super.didUpdateWidget(old);
    if (old.controller != widget.controller) {
      old.controller?._state = null;
      widget.controller?._state = this;
    }
    final maxIndex = math.max(0, widget.itemCount - 1);
    if (_index > maxIndex) _index = maxIndex;
  }

  @override
  void dispose() {
    widget.controller?._state = null;
    _anim.dispose();
    super.dispose();
  }

  bool _canGo(int dir) =>
      dir > 0 ? _index < widget.itemCount - 1 : dir < 0 && _index > 0;

  // ---- gestures --------------------------------------------------------

  void _onDragStart(DragStartDetails d) {
    if (_hintPeek || (_hintDone != null && !_hintDone!.isCompleted)) {
      _cancelHint();
    }
    if (_anim.isAnimating) return;
    _dragPx = 0;
    _dir = 0;
    _angle = 0;
    _crossedHalf = false;
  }

  void _onDragUpdate(DragUpdateDetails d) {
    if (_anim.isAnimating) return;
    _dragPx += d.delta.dy;
    if (_dir == 0) {
      final wanted = _dragPx < 0 ? 1 : (_dragPx > 0 ? -1 : 0);
      if (wanted == 0 || !_canGo(wanted)) {
        _dragPx = 0;
        return;
      }
      _dir = wanted;
    }
    // drag in the flip direction (up for forward, down for backward)
    final along = -_dir * _dragPx;
    if (along <= 0) {
      setState(() {
        _angle = 0;
        _dir = 0;
        _dragPx = 0;
      });
      return;
    }
    final a = FlipPhysics.angleForDrag(along);
    setState(() => _angle = a);
    _tickHaptic(a);
  }

  void _onDragEnd(DragEndDetails d) {
    if (_dir == 0 || _anim.isAnimating) {
      return;
    }
    // px/ms in the flip direction
    final v = FlipPhysics.pxPerMs(-_dir * d.velocity.pixelsPerSecond.dy);
    final complete =
        FlipPhysics.shouldComplete(_angle, v) && !FlipPhysics.isCounterFlick(v);
    _settle(complete ? 180 : 0);
  }

  void _onDragCancel() {
    if (_dir != 0 && !_anim.isAnimating) _settle(0);
  }

  void _tickHaptic(double a) {
    if (!widget.enableHaptics) return;
    if (!_crossedHalf && a >= FlipPhysics.completeAngle) {
      _crossedHalf = true;
      InfactsHaptics.commit();
    } else if (_crossedHalf && a < FlipPhysics.completeAngle) {
      _crossedHalf = false;
    }
  }

  void _landHaptic() {
    if (!widget.enableHaptics) return;
    InfactsHaptics.land();
  }

  // ---- animation -------------------------------------------------------

  void _settle(double target) {
    _from = _angle;
    _to = target;
    _completing = target == 180;
    if (_completing && _dir != 0) {
      final maxIndex = math.max(0, widget.itemCount - 1);
      final targetIndex = (_index + _dir).clamp(0, maxIndex).toInt();
      widget.onCommit?.call(targetIndex);
    }
    _anim.duration = FlipPhysics.settleDuration(
      _from,
      _to,
      completing: _completing,
    );
    _anim.forward(from: 0);
  }

  void _onTick() {
    final t = InfactsFlip.easing.transform(_anim.value);
    final a = _from + (_to - _from) * t;
    setState(() => _angle = a);
    _tickHaptic(a);
  }

  void _onStatus(AnimationStatus s) {
    if (s != AnimationStatus.completed) return;
    if (_hintPeek) {
      _hintPeek = false;
      _settle(0);
      return;
    }
    final moved = _completing && _dir != 0;
    setState(() {
      if (moved) _index += _dir;
      _angle = 0;
      _dir = 0;
      _dragPx = 0;
      _crossedHalf = false;
    });
    if (moved) {
      _landHaptic();
      widget.onIndexChanged?.call(_index);
    }
    final done = _hintDone;
    if (done != null && !done.isCompleted) {
      done.complete();
      _hintDone = null;
    }
  }

  void _cancelHint() {
    _hintPeek = false;
    if (_anim.isAnimating) _anim.stop();
    setState(() {
      _angle = 0;
      _dir = 0;
      _dragPx = 0;
      _crossedHalf = false;
    });
    final done = _hintDone;
    if (done != null && !done.isCompleted) {
      done.complete();
      _hintDone = null;
    }
  }

  Future<void> _playScrollHint() async {
    if (_anim.isAnimating || !_canGo(1) || _dir != 0) return;
    final done = Completer<void>();
    _hintDone = done;
    _hintPeek = true;
    setState(() {
      _dir = 1;
      _angle = 0;
      _dragPx = 0;
      _crossedHalf = false;
    });
    _from = 0;
    _to = 14;
    _completing = false;
    _anim.duration = const Duration(milliseconds: 520);
    _anim.forward(from: 0);
    await done.future;
  }

  void _flipProgrammatically(int dir) {
    if (_anim.isAnimating || !_canGo(dir) || !widget.enabled) return;
    setState(() {
      _dir = dir;
      _angle = 0;
    });
    _settle(180);
  }

  void _jumpTo(int i) {
    if (_anim.isAnimating) _anim.stop();
    setState(() {
      _index = i.clamp(0, math.max(0, widget.itemCount - 1));
      _dir = 0;
      _angle = 0;
    });
    widget.onIndexChanged?.call(_index);
  }

  // ---- build -----------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    if (widget.itemCount == 0) return const SizedBox.shrink();
    return Semantics(
      onScrollUp: _canGo(1) ? () => _flipProgrammatically(1) : null,
      onScrollDown: _canGo(-1) ? () => _flipProgrammatically(-1) : null,
      child: GestureDetector(
        // Translucent so footer IconButtons still win taps; drag still works on the card body.
        behavior: HitTestBehavior.translucent,
        onVerticalDragStart: widget.enabled ? _onDragStart : null,
        onVerticalDragUpdate: widget.enabled ? _onDragUpdate : null,
        onVerticalDragEnd: widget.enabled ? _onDragEnd : null,
        onVerticalDragCancel: widget.enabled ? _onDragCancel : null,
        child: LayoutBuilder(
          builder: (context, c) {
            final size = Size(c.maxWidth, c.maxHeight);
            if (_dir == 0) {
              return SizedBox.fromSize(
                size: size,
                child: KeyedSubtree(
                  key: ValueKey('card-$_index'),
                  child: widget.itemBuilder(context, _index),
                ),
              );
            }
            return SizedBox.fromSize(
              size: size,
              child: _buildFlipping(context, size),
            );
          },
        ),
      ),
    );
  }

  Widget _full(BuildContext context, int i, Size s) => SizedBox(
    width: s.width,
    height: s.height,
    child: widget.itemBuilder(context, i),
  );

  /// Top half height in whole pixels. Fractional splits leave a seam that
  /// makes the rounded bottom corners shimmer during the flip.
  static double _topHalfHeight(Size s) => (s.height / 2).floorToDouble();

  /// Top or bottom half of card [i], sized to the stack height split in whole pixels.
  Widget _half(BuildContext context, int i, Size s, {required bool top}) =>
      SizedBox(
        width: s.width,
        height: top ? _topHalfHeight(s) : s.height - _topHalfHeight(s),
        child: ClipRect(
          child: OverflowBox(
            alignment: top ? Alignment.topCenter : Alignment.bottomCenter,
            minHeight: s.height,
            maxHeight: s.height,
            minWidth: s.width,
            maxWidth: s.width,
            child: _full(context, i, s),
          ),
        ),
      );

  Widget _scrim(Widget child, double opacity) => Stack(
    fit: StackFit.passthrough,
    children: [
      child,
      if (opacity > 0)
        Positioned.fill(
          child: IgnorePointer(
            child: ColoredBox(color: Colors.black.withValues(alpha: opacity)),
          ),
        ),
    ],
  );

  Widget _buildFlipping(BuildContext context, Size s) {
    final a = _angle;
    final rad = a * math.pi / 180;
    final forward = _dir > 0;
    final current = _index;
    final other = _index + _dir;
    final half = _topHalfHeight(s);
    final bottomHalf = s.height - half;

    // Perspective: 1400 px, pivot on the centre line.
    final m = Matrix4.identity()
      ..setEntry(3, 2, 1 / InfactsFlip.perspectivePx)
      ..rotateX(forward ? -rad : rad);

    final pastHalf = a > FlipPhysics.completeAngle;

    Widget flapFace;
    if (!pastHalf) {
      flapFace = _scrim(
        _half(context, current, s, top: !forward),
        FlipPhysics.frontDarkness(a),
      );
    } else {
      flapFace = _scrim(
        Transform(
          alignment: Alignment.center,
          transform: Matrix4.rotationX(math.pi),
          child: _half(context, other, s, top: forward),
        ),
        FlipPhysics.backDarkness(a),
      );
    }

    // Static layers beneath the flap.
    final staticTop = forward ? current : other;
    final staticBottom = forward ? other : current;
    // Cast shadow on the revealed half while the flap is lifting.
    final revealed = a < 90 ? 0.28 * (1 - a / 90) : 0.0;

    // One rounded clip for the whole flipping card (bottom corners only, same
    // radius as FeedCard). Clipping once here keeps the corners and the
    // darkening overlay on the same edge instead of being clipped per half.
    return ClipRRect(
      borderRadius: const BorderRadius.vertical(bottom: Radius.circular(16)),
      clipBehavior: Clip.antiAlias,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Positioned(
            left: 0,
            top: 0,
            width: s.width,
            height: half,
            child: forward
                ? _half(context, staticTop, s, top: true)
                : _scrim(_half(context, staticTop, s, top: true), revealed),
          ),
          Positioned(
            left: 0,
            top: half,
            width: s.width,
            height: bottomHalf,
            child: forward
                ? _scrim(_half(context, staticBottom, s, top: false), revealed)
                : _half(context, staticBottom, s, top: false),
          ),
          Positioned(
            left: 0,
            top: forward ? half : 0,
            width: s.width,
            height: forward ? bottomHalf : half,
            child: Transform(
              alignment: forward ? Alignment.topCenter : Alignment.bottomCenter,
              transform: m,
              child: flapFace,
            ),
          ),
        ],
      ),
    );
  }
}
