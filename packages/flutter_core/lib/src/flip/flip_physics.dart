import 'dart:math' as math;

import '../tokens.dart';

/// Pure maths for the Infacts 3D flip, driven by `design-tokens.json`:
///
///  * a vertical drag of [dragFor180deg] px equals 180 degrees
///  * the flip completes past [completeAngle] degrees, or on a flick faster
///    than [flickVelocityPxPerMs] px/ms in the flip direction
///  * the settle animation lasts [duration] on cubic-bezier(.33,0,.2,1)
///  * perspective is [perspectivePx] px
abstract final class FlipPhysics {
  static const double dragFor180deg = InfactsFlip.dragFor180deg;
  static const double completeAngle = InfactsFlip.completeAngle;
  static const double flickVelocityPxPerMs = InfactsFlip.flickVelocityPxPerMs;
  static const double perspective = InfactsFlip.perspectivePx;

  /// Degrees (0..180, unsigned) for a drag of [dragPx] logical pixels.
  static double angleForDrag(double dragPx) =>
      (dragPx.abs() / dragFor180deg * 180).clamp(0.0, 180.0);

  /// Inverse of [angleForDrag].
  static double dragForAngle(double degrees) => degrees / 180 * dragFor180deg;

  /// Convert a velocity in px/s (Flutter) to px/ms.
  static double pxPerMs(double pxPerSecond) => pxPerSecond / 1000;

  /// Whether a release at [angleDeg] with [velocityPxPerMs] (positive = moving
  /// in the flip direction) completes the flip.
  static bool shouldComplete(double angleDeg, double velocityPxPerMs) =>
      angleDeg > completeAngle || velocityPxPerMs > flickVelocityPxPerMs;

  /// Whether a flick *against* the flip direction should cancel it even when
  /// the angle is past 90 degrees.
  static bool isCounterFlick(double velocityPxPerMs) =>
      velocityPxPerMs < -flickVelocityPxPerMs;

  /// Front face darkens to 50% over 0..90deg (0 afterwards).
  static double frontDarkness(double angleDeg) =>
      angleDeg >= 90 ? 0.5 : 0.5 * (angleDeg / 90);

  /// Back face lightens from 50% (at 90deg) to 0% (at 180deg).
  static double backDarkness(double angleDeg) =>
      angleDeg <= 90 ? 0.5 : 0.5 * (1 - (angleDeg - 90) / 90);

  /// Animation time for a settle from [fromAngle] to [toAngle]. A full
  /// 0 -> 180 flip is always [InfactsFlip.duration] (620 ms); cancelling a
  /// partial drag is proportional with a floor so it never feels abrupt.
  static Duration settleDuration(
    double fromAngle,
    double toAngle, {
    bool completing = true,
  }) {
    if (completing) return InfactsFlip.duration;
    final frac = (fromAngle - toAngle).abs() / 180;
    return Duration(
      milliseconds: math.max(220, (InfactsFlip.durationMs * frac).round()),
    );
  }
}
