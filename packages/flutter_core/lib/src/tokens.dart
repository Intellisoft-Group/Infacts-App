import 'package:flutter/animation.dart';
import 'package:flutter/material.dart';

/// Colour tokens from Foundations design board + design-tokens.json.
abstract final class InfactsColors {
  static const brand = Color(0xFFE8452C);
  static const brandDeep = Color(0xFFA62916);
  static const brandText = Color(0xFFC2321C);
  static const brandTint = Color(0xFFFDEEEA);
  static const ink = Color(0xFF111318);
  static const inkAdmin = Color(0xFF14161C);
  static const slate = Color(0xFF3B3F4A);
  static const grey600 = Color(0xFF5B6070);
  static const grey400 = Color(0xFF8A8F9C);
  /// Foundations board uses #ECEDF1 for Line.
  static const line = Color(0xFFECEDF1);
  /// Foundations board uses #F6F7F9 for Canvas.
  static const canvas = Color(0xFFF6F7F9);
  static const surface = Color(0xFFFFFFFF);
  static const success = Color(0xFF1F7A45);
  static const successBg = Color(0xFFE7F4EC);
  static const warning = Color(0xFF9A5B00);
  static const warningBg = Color(0xFFFFF4DB);
  /// Status "In review" from Foundations.
  static const inReviewBg = Color(0xFFFFF4D6);
  static const inReviewFg = Color(0xFF7A5300);
  static const publishedBg = Color(0xFFE2F3E8);
  static const publishedFg = Color(0xFF1F6B3D);
  static const scheduledBg = Color(0xFFE5EEFB);
  static const scheduledFg = Color(0xFF1E4E8C);
  static const rejectedBg = Color(0xFFFDEEEA);
  static const rejectedFg = Color(0xFFA62916);
  static const info = Color(0xFF1E5BB8);
  static const infoBg = Color(0xFFE8F0FC);
  static const error = Color(0xFFB3261E);
  static const errorBg = Color(0xFFFDECEA);
  static const verifiedBlue = Color(0xFF1A73E8);
  static const contributorBg = Color(0xFFECEDF1);
  static const contributorFg = Color(0xFF3B3F4A);
  static const chipBorder = Color(0xFFDADCE3);

  /// Dark feed canvas (design 3-01 / 3-03).
  static const darkCanvas = Color(0xFF000000);
  /// Dark card surface from LanguageCards / DarkFeed.
  static const darkSurface = Color(0xFF1A1C22);
  static const darkLine = Color(0xFF2A2E38);
  static const darkLink = Color(0xFFF3B7A9);

  /// Feed / onboarding-dark canvas (Main.dc.html, Splash.dc.html).
  static const feedCanvas = Color(0xFF101116);
  /// Back-stack cards peeking under the feed card.
  static const stackMid = Color(0xFF3A3D47);
  static const stackBack = Color(0xFF2A2C34);
  static const darkChip = Color(0xFF23252D);
  static const subtleSurface = Color(0xFFF0F1F4);
  static const hairline = Color(0xFFF0F1F4);
  static const grey200 = Color(0xFFC9CCD6);
  static const whatsapp = Color(0xFF1F7A45);
  static const verdictFalse = Color(0xFFB3261E);

  /// Dark card text colours (Card.dc.html `th` for dark).
  static const darkInk = Color(0xFFF2F3F5);
  static const darkSub = Color(0xFFA6AAB5);
  static const darkBody = Color(0xFFD5D8DF);
  static const darkCardLine = Color(0xFF2A2C34);
}

abstract final class InfactsSpace {
  static const double s4 = 4;
  static const double s8 = 8;
  static const double s12 = 12;
  static const double s16 = 16;
  static const double s20 = 20;
  static const double s24 = 24;
  static const double s32 = 32;
}

abstract final class InfactsRadius {
  static const double status = 6;
  static const double breaking = 6;
  static const double category = 6;
  static const double contributor = 5;
  static const double chip = 18;
  static const double input = 10;
  /// Foundations buttons use 14.
  static const double button = 14;
  static const double card = 14;
  static const double feedCard = 20;
  static const double sheet = 20;
}

abstract final class InfactsSize {
  static const double button = 50;
  static const double buttonFoundations = 48;
  static const double input = 48;
  static const double listRow = 56;
  static const double appBar = 56;
  static const double statusBar = 44;
  /// Reader bottom nav height (content row; plus system bottom inset).
  static const double tabBar = 68;
  static const double touchMin = 44;
  static const double heroHeight = 235;
  static const double chipHeight = 36;
  static const double breakingHeight = 26;
}

abstract final class InfactsFlip {
  static const double cardWidth = 366;
  static const double cardHeight = 676;
  static const double dragFor180deg = 338;
  static const double completeAngle = 90;
  static const double flickVelocityPxPerMs = 0.35;
  static const int durationMs = 620;
  static const Duration duration = Duration(milliseconds: durationMs);
  static const Curve easing = Cubic(0.33, 0, 0.2, 1);
  static const double perspectivePx = 1400;
}

abstract final class InfactsAds {
  static const int oneAdEveryNCards = 4;
  static const int adminMin = 2;
  static const int adminMax = 12;
}

abstract final class InfactsPay {
  static const int perThousandViewsINR = 10;
  static const int viewMinSeconds = 3;
  static const int countWindowDays = 30;
  static const int minPayoutINR = 100;
  static const String payoutDay = 'Monday';

  static double earningsForViews(int views) =>
      views / 1000 * perThousandViewsINR;
}

abstract final class InfactsFonts {
  static const display = 'Space Grotesk';
  static const body = 'Inter';
  /// Fallback chain so Indian scripts never render as tofu (□).
  /// Names match google_fonts resolved [fontFamily] values.
  static const indic = [
    'NotoSansTelugu',
    'NotoSansDevanagari',
    'NotoSansTamil',
    'NotoSansKannada',
    'NotoSansMalayalam',
    'NotoSansBengali',
    'NotoSansGujarati',
    'NotoSansGurmukhi',
    'NotoSansOriya',
    'NotoNastaliqUrdu',
    'NotoSansArabic',
    'NotoSansMeeteiMayek',
    'NotoSansOlChiki',
  ];

  /// Keeps Indic fallbacks when building a [TextStyle] that sets [fontFamily].
  static TextStyle withIndic(TextStyle style, {List<String>? fallback}) =>
      style.copyWith(
        fontFamilyFallback: fallback ??
            style.fontFamilyFallback ??
            InfactsFonts.indic,
      );
}
