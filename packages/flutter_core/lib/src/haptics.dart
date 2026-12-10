import 'package:flutter/services.dart';

/// Soft system haptics for the flip feed (swipe only).
class InfactsHaptics {
  InfactsHaptics._();

  /// Flip passed the commit threshold (~90°).
  static Future<void> commit() => HapticFeedback.selectionClick();

  /// Flip settled and the card index changed.
  static Future<void> land() => HapticFeedback.lightImpact();
}
