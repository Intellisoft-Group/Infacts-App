import 'package:flutter/material.dart';

import '../tokens.dart';

/// Shared Infacts brand mark sizes. Navigation tops use [chrome] in both apps.
abstract final class InfactsBrandSize {
  static const double splash = 56;
  static const double onboarding = 28;

  /// In-app top navigation lockup — exact Main.dc.html / FeedTopBar:
  /// mark 30×30, gap 8, wordmark height 20.
  static const double chrome = 30;
  static const double chromeGap = 8;
  static const double chromeWordmark = 20;
}

/// Exact Feed/Main top lockup: left-aligned mark + wordmark.
/// Used by Reader (Feed/Discover/Library/Profile) and Reporter tops.
class InfactsNavBrand extends StatelessWidget {
  const InfactsNavBrand({
    super.key,
    this.onDark = false,
    this.padding = const EdgeInsets.fromLTRB(16, 20, 16, 0),
    this.gapBelow = 20,
  });

  final bool onDark;
  final EdgeInsetsGeometry padding;
  final double gapBelow;

  /// The lockup alone (no outer padding / gap). Safe inside FeedTopBar rows.
  static Widget lockup({bool onDark = false}) => Row(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          InfactsMark(size: InfactsBrandSize.chrome),
          const SizedBox(width: InfactsBrandSize.chromeGap),
          InfactsWordmark(height: InfactsBrandSize.chromeWordmark, onDark: onDark),
        ],
      );

  @override
  Widget build(BuildContext context) => Padding(
        padding: padding,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Align(
              alignment: Alignment.centerLeft,
              child: lockup(onDark: onDark),
            ),
            if (gapBelow > 0) SizedBox(height: gapBelow),
          ],
        ),
      );
}

/// The Infacts quote-mark logo (bundled asset) with a graceful fallback.
class InfactsMark extends StatelessWidget {
  const InfactsMark({super.key, this.size = 40});
  final double size;

  @override
  Widget build(BuildContext context) => SizedBox(
        width: size,
        height: size,
        child: Image.asset(
          'assets/infacts-mark.png',
          package: 'flutter_core',
          width: size,
          height: size,
          fit: BoxFit.contain,
          filterQuality: FilterQuality.medium,
          errorBuilder: (_, _, _) => Container(
            width: size,
            height: size,
            decoration: BoxDecoration(
              color: InfactsColors.brand,
              borderRadius: BorderRadius.circular(size * 0.3),
            ),
            alignment: Alignment.center,
            child: Text('“',
                style: TextStyle(color: Colors.white, fontSize: size * 0.7, height: 1)),
          ),
        ),
      );
}

/// The "infacts" wordmark image. [onDark] picks the white variant.
class InfactsWordmark extends StatelessWidget {
  const InfactsWordmark({super.key, this.height = 20, this.onDark = false});
  final double height;
  final bool onDark;

  /// Intrinsic aspect ratio of the wordmark PNGs (419 x 96).
  static const double aspect = 419 / 96;

  @override
  Widget build(BuildContext context) {
    final w = height * aspect;
    return SizedBox(
      width: w,
      height: height,
      child: Image.asset(
        onDark
            ? 'assets/infacts-wordmark-light.png'
            : 'assets/infacts-wordmark-dark.png',
        package: 'flutter_core',
        height: height,
        width: w,
        fit: BoxFit.contain,
        filterQuality: FilterQuality.medium,
        errorBuilder: (_, _, _) => Text(
          'infacts',
          style: (Theme.of(context).textTheme.displayLarge ?? const TextStyle()).copyWith(
            fontSize: height * 1.1,
            fontWeight: FontWeight.w700,
            letterSpacing: -0.5,
            color: onDark ? Colors.white : InfactsColors.ink,
            height: 1,
          ),
        ),
      ),
    );
  }
}

/// Mark + wordmark lock-up. [size] is the mark size; the wordmark is
/// 0.65 x [size] tall (Language.dc.html: 46 / 30, Main.dc.html: 30 / 20).
class InfactsLogo extends StatelessWidget {
  const InfactsLogo({super.key, this.size = InfactsBrandSize.chrome, this.color, this.onDark});
  final double size;

  /// Legacy: a light [color] selects the white wordmark.
  final Color? color;
  final bool? onDark;

  @override
  Widget build(BuildContext context) {
    final dark = onDark ??
        (color != null
            ? color!.computeLuminance() > 0.5
            : Theme.of(context).brightness == Brightness.dark);
    return SizedBox(
      height: size,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          InfactsMark(size: size),
          SizedBox(width: size * 0.22),
          InfactsWordmark(height: size * 0.65, onDark: dark),
        ],
      ),
    );
  }
}
