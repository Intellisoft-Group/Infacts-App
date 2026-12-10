import 'package:flutter/material.dart';

import '../tokens.dart';

/// Full-screen system state (AppStates.dc.html): 72 px glyph disc, title,
/// body, primary CTA and optional text action.
class SystemStateView extends StatelessWidget {
  const SystemStateView({
    super.key,
    required this.glyph,
    required this.title,
    required this.body,
    this.cta,
    this.onCta,
    this.alt,
    this.onAlt,
    this.dark = false,
    this.discBg,
    this.discFg,
    this.kicker,
    this.chips = const [],
  });

  final String glyph;
  final String title;
  final String body;
  final String? cta;
  final VoidCallback? onCta;
  final String? alt;
  final VoidCallback? onAlt;
  final bool dark;
  final Color? discBg;
  final Color? discFg;
  final String? kicker;
  final List<Widget> chips;

  factory SystemStateView.offline({
    Key? key,
    VoidCallback? onReadSaved,
    VoidCallback? onRetry,
    bool dark = false,
  }) => SystemStateView(
    key: key,
    dark: dark,
    glyph: '\u00D7',
    discBg: InfactsColors.brandTint,
    discFg: InfactsColors.brandDeep,
    title: "You're offline",
    body:
        "Check your connection and try again. You can still read stories "
        "you've saved.",
    cta: 'Read saved stories',
    onCta: onReadSaved,
    alt: 'Try again',
    onAlt: onRetry,
  );

  factory SystemStateView.endOfFeed({
    Key? key,
    String? place,
    VoidCallback? onDiscover,
    VoidCallback? onArchive,
  }) => SystemStateView(
    key: key,
    dark: true,
    glyph: '\u2713',
    discBg: const Color(0xFF23252D),
    discFg: InfactsColors.brand,
    title: "You're all caught up",
    body: place == null
        ? "That's all the news for today. Check back later."
        : "That's all the news for $place today. Check back later.",
    cta: 'Explore Discover',
    onCta: onDiscover,
    alt: 'Read an earlier day',
    onAlt: onArchive,
  );

  /// Soft loop card — keeps the flip session interactive when paging is done.
  factory SystemStateView.feedLoop({
    Key? key,
    VoidCallback? onNewest,
    VoidCallback? onRefresh,
  }) => SystemStateView(
    key: key,
    dark: true,
    glyph: '\u21BB',
    discBg: const Color(0xFF23252D),
    discFg: InfactsColors.brand,
    title: "You're caught up",
    body: 'More stories will land as the desk publishes. Swipe back to the newest.',
    cta: 'Back to newest',
    onCta: onNewest,
    alt: 'Refresh feed',
    onAlt: onRefresh,
  );

  factory SystemStateView.emptyLibrary({
    Key? key,
    String title = 'Nothing saved yet',
    String body = 'Tap the bookmark on any story to keep it here.',
    VoidCallback? onBrowse,
  }) => SystemStateView(
    key: key,
    glyph: '\u2606',
    discBg: InfactsColors.contributorBg,
    discFg: InfactsColors.grey600,
    title: title,
    body: body,
    cta: 'Browse the feed',
    onCta: onBrowse,
  );

  factory SystemStateView.notificationPrimer({
    Key? key,
    VoidCallback? onAllow,
    VoidCallback? onLater,
  }) => SystemStateView(
    key: key,
    glyph: '\u2022',
    discBg: InfactsColors.brandTint,
    discFg: InfactsColors.brand,
    title: 'Stay in the loop',
    body:
        'Get breaking news for your area as it happens. You choose what to '
        'hear about - change it any time.',
    cta: 'Turn on notifications',
    onCta: onAllow,
    alt: 'Not now',
    onAlt: onLater,
  );

  /// Hard block when [onLater] is null; soft prompt when [onLater] is set.
  factory SystemStateView.forceUpdate({
    Key? key,
    VoidCallback? onUpdate,
    VoidCallback? onLater,
    String version = '',
    String? notes,
  }) {
    final detail = (notes ?? '').trim();
    final ver = version.trim();
    final body = detail.isNotEmpty
        ? detail
        : onLater == null
            ? 'A newer version is needed to keep reading the news. It only takes a '
                'moment.${ver.isEmpty ? '' : ' ($ver)'}'
            : 'A newer version of Infacts is available.'
                '${ver.isEmpty ? '' : ' ($ver)'} Update when you can for the latest fixes.';
    return SystemStateView(
      key: key,
      glyph: '\u2191',
      discBg: InfactsColors.brandTint,
      discFg: InfactsColors.brand,
      title: onLater == null ? 'Please update Infacts' : 'Update available',
      body: body,
      cta: 'Update now',
      onCta: onUpdate,
      alt: onLater == null ? null : 'Later',
      onAlt: onLater,
    );
  }

  @override
  Widget build(BuildContext context) {
    final bg = dark ? InfactsColors.feedCanvas : Colors.white;
    final fg = dark ? Colors.white : InfactsColors.inkAdmin;
    final sub = dark ? InfactsColors.grey200 : InfactsColors.grey600;
    final displayStyle = Theme.of(context).textTheme.displayLarge;
    return Container(
      color: bg,
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 36),
      child: Center(
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 72,
                height: 72,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color:
                      discBg ??
                      (dark
                          ? InfactsColors.darkChip
                          : InfactsColors.contributorBg),
                ),
                child: Text(
                  glyph,
                  style: TextStyle(
                    fontFamily: displayStyle?.fontFamily,
                            fontFamilyFallback: displayStyle?.fontFamilyFallback ?? InfactsFonts.indic,
                    fontSize: 30,
                    fontWeight: FontWeight.w700,
                    color: discFg ?? InfactsColors.brand,
                    height: 1,
                  ),
                ),
              ),
              const SizedBox(height: 22),
              Text(
                title,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontFamily: displayStyle?.fontFamily,
                            fontFamilyFallback: displayStyle?.fontFamilyFallback ?? InfactsFonts.indic,
                  fontSize: 22,
                  fontWeight: FontWeight.w700,
                  height: 1.2,
                  color: fg,
                ),
              ),
              const SizedBox(height: 10),
              Text(
                body,
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 14.5, height: 1.5, color: sub),
              ),
              if (chips.isNotEmpty) ...[
                const SizedBox(height: 16),
                Wrap(spacing: 8, runSpacing: 8, children: chips),
              ],
              if (cta != null) ...[
                const SizedBox(height: 26),
                SizedBox(
                  width: double.infinity,
                  height: 50,
                  child: FilledButton(
                    onPressed: onCta,
                    style: FilledButton.styleFrom(
                      backgroundColor: InfactsColors.brand,
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(InfactsRadius.button),
                      ),
                      textStyle: const TextStyle(
                        fontSize: 15.5,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    child: Text(cta!),
                  ),
                ),
              ],
              if (alt != null) ...[
                const SizedBox(height: 6),
                TextButton(
                  onPressed: onAlt,
                  style: TextButton.styleFrom(
                    foregroundColor: dark
                        ? InfactsColors.darkLink
                        : InfactsColors.brandText,
                    minimumSize: const Size(0, 44),
                    textStyle: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  child: Text(alt!),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// Slim "No connection" banner pinned to the top of a screen.
class OfflineStrip extends StatelessWidget {
  const OfflineStrip({super.key, this.label = 'Offline - showing saved stories'});
  final String label;

  @override
  Widget build(BuildContext context) => Container(
    width: double.infinity,
    padding: const EdgeInsets.symmetric(vertical: 7, horizontal: 16),
    color: InfactsColors.inkAdmin,
    child: Text(
      label,
      textAlign: TextAlign.center,
      style: const TextStyle(
        fontSize: 12,
        fontWeight: FontWeight.w600,
        color: Colors.white,
      ),
    ),
  );
}
