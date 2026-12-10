import 'package:flutter/material.dart';

import '../tokens.dart';

enum InfactsButtonVariant { primary, secondary, dark, deep }

/// Foundations buttons: h 48–50, radius 14, Inter 15/600.
class InfactsButton extends StatelessWidget {
  const InfactsButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.variant = InfactsButtonVariant.primary,
    this.icon,
    this.loading = false,
    this.expanded = true,
    this.height = InfactsSize.button,
    this.fontSize = 15,
    this.horizontalPadding = 20,
  });

  const InfactsButton.primary({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.loading = false,
    this.expanded = true,
    this.height = InfactsSize.button,
    this.fontSize = 15,
    this.horizontalPadding = 20,
  }) : variant = InfactsButtonVariant.primary;

  const InfactsButton.secondary({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.loading = false,
    this.expanded = true,
    this.height = InfactsSize.button,
    this.fontSize = 15,
    this.horizontalPadding = 20,
  }) : variant = InfactsButtonVariant.secondary;

  const InfactsButton.dark({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.loading = false,
    this.expanded = true,
    this.height = InfactsSize.button,
    this.fontSize = 15,
    this.horizontalPadding = 20,
  }) : variant = InfactsButtonVariant.dark;

  /// Breaking-desk red (#A62916) used for urgent CTAs.
  const InfactsButton.deep({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.loading = false,
    this.expanded = true,
    this.height = InfactsSize.button,
    this.fontSize = 15,
    this.horizontalPadding = 20,
  }) : variant = InfactsButtonVariant.deep;

  final String label;
  final VoidCallback? onPressed;
  final InfactsButtonVariant variant;
  final IconData? icon;
  final bool loading;
  final bool expanded;
  final double height;
  final double fontSize;
  final double horizontalPadding;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final (bg, fg, borderW, borderC) = switch (variant) {
      InfactsButtonVariant.primary => (
        InfactsColors.brand,
        Colors.white,
        0.0,
        Colors.transparent,
      ),
      InfactsButtonVariant.secondary => (
        isDark ? InfactsColors.darkSurface : Colors.white,
        isDark ? Colors.white : InfactsColors.ink,
        1.5,
        isDark ? InfactsColors.darkLine : InfactsColors.chipBorder,
      ),
      InfactsButtonVariant.dark => (
        InfactsColors.inkAdmin,
        Colors.white,
        0.0,
        Colors.transparent,
      ),
      InfactsButtonVariant.deep => (
        InfactsColors.brandDeep,
        Colors.white,
        0.0,
        Colors.transparent,
      ),
    };
    final enabled = onPressed != null && !loading;

    final child = Row(
      mainAxisSize: expanded ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (loading)
          SizedBox(
            width: 18,
            height: 18,
            child: CircularProgressIndicator(strokeWidth: 2, color: fg),
          )
        else ...[
          if (icon != null) ...[
            Icon(icon, size: 20, color: fg),
            const SizedBox(width: 8),
          ],
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: InfactsFonts.withIndic(
                TextStyle(
                  color: fg,
                  fontSize: fontSize,
                  fontWeight: FontWeight.w600,
                  height: 1.2,
                  fontFamily: InfactsFonts.body,
                ),
              ),
            ),
          ),
        ],
      ],
    );

    return Opacity(
      opacity: onPressed == null ? 0.45 : 1,
      child: Material(
        color: bg,
        borderRadius: BorderRadius.circular(InfactsRadius.button),
        child: InkWell(
          borderRadius: BorderRadius.circular(InfactsRadius.button),
          onTap: enabled ? onPressed : null,
          child: Container(
            height: height,
            padding: EdgeInsets.symmetric(horizontal: horizontalPadding),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(InfactsRadius.button),
              border: Border.all(color: borderC, width: borderW),
            ),
            child: Center(widthFactor: expanded ? null : 1, child: child),
          ),
        ),
      ),
    );
  }
}

/// Selected chip: h 36, r 18, ink fill. Unselected: 1.5px #DADCE3 border.
class InfactsChip extends StatelessWidget {
  const InfactsChip({
    super.key,
    required this.label,
    this.selected = false,
    this.onTap,
    this.icon,
  });

  final String label;
  final bool selected;
  final VoidCallback? onTap;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final bg = selected
        ? (isDark ? Colors.white : InfactsColors.ink)
        : (isDark ? InfactsColors.darkSurface : Colors.white);
    final fg = selected
        ? (isDark ? InfactsColors.ink : Colors.white)
        : (isDark ? Colors.white : InfactsColors.slate);
    return Material(
      color: bg,
      borderRadius: BorderRadius.circular(InfactsRadius.chip),
      child: InkWell(
        borderRadius: BorderRadius.circular(InfactsRadius.chip),
        onTap: onTap,
        child: Container(
          height: InfactsSize.chipHeight,
          padding: const EdgeInsets.symmetric(horizontal: 14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(InfactsRadius.chip),
            border: selected
                ? null
                : Border.all(
                    color: isDark
                        ? InfactsColors.darkLine
                        : InfactsColors.chipBorder,
                    width: 1.5,
                  ),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (icon != null) ...[
                Icon(icon, size: 16, color: fg),
                const SizedBox(width: 6),
              ],
              Text(
                label,
                style: TextStyle(
                  color: fg,
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  height: 1.2,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

enum StatusTone { success, warning, info, error, neutral, brand, inReview, published, scheduled, rejected }

/// Foundations status pills: radius 6, pad 4 8, 12/700.
class StatusBadge extends StatelessWidget {
  const StatusBadge({
    super.key,
    required this.label,
    this.tone = StatusTone.neutral,
    this.background,
    this.foreground,
    this.compact = false,
    this.radius = InfactsRadius.status,
  });

  factory StatusBadge.fromStatus(String status) {
    final s = status.toUpperCase();
    switch (s) {
      case 'PUBLISHED':
      case 'APPROVED':
      case 'PAID':
        return StatusBadge(label: _title(s), tone: StatusTone.published);
      case 'IN_REVIEW':
      case 'UNDER_REVIEW':
      case 'PENDING':
      case 'PROCESSING':
        return StatusBadge(label: _friendly(s), tone: StatusTone.inReview);
      case 'SCHEDULED':
        return const StatusBadge(label: 'Scheduled', tone: StatusTone.scheduled);
      case 'REJECTED':
      case 'FAILED':
        return StatusBadge(label: _title(s), tone: StatusTone.rejected);
      case 'CLAIMED':
      case 'SUBMITTED':
        return StatusBadge(label: _title(s), tone: StatusTone.info);
      default:
        return StatusBadge(label: _title(s), tone: StatusTone.neutral);
    }
  }

  static String _title(String s) {
    final w = s.toLowerCase().split('_');
    return w
        .map((e) => e.isEmpty ? e : e[0].toUpperCase() + e.substring(1))
        .join(' ');
  }

  static String _friendly(String s) {
    if (s == 'IN_REVIEW' || s == 'UNDER_REVIEW') return 'In review';
    return _title(s);
  }

  final String label;
  final StatusTone tone;

  /// Optional explicit colours (reporter app status pills).
  final Color? background;
  final Color? foreground;

  /// Compact 20 px badge used in dense list rows (11.5/700).
  final bool compact;

  /// Corner radius; defaults to the shared status token (6).
  final double radius;

  @override
  Widget build(BuildContext context) {
    final (toneBg, toneFg) = switch (tone) {
      StatusTone.published || StatusTone.success => (
        InfactsColors.publishedBg,
        InfactsColors.publishedFg,
      ),
      StatusTone.inReview || StatusTone.warning => (
        InfactsColors.inReviewBg,
        InfactsColors.inReviewFg,
      ),
      StatusTone.scheduled || StatusTone.info => (
        InfactsColors.scheduledBg,
        InfactsColors.scheduledFg,
      ),
      StatusTone.rejected || StatusTone.error => (
        InfactsColors.rejectedBg,
        InfactsColors.rejectedFg,
      ),
      StatusTone.brand => (InfactsColors.brandTint, InfactsColors.brandText),
      StatusTone.neutral => (InfactsColors.contributorBg, InfactsColors.grey600),
    };
    final bg = background ?? toneBg;
    final fg = foreground ?? toneFg;
    return Container(
      height: compact ? 20 : null,
      alignment: compact ? Alignment.center : null,
      padding: EdgeInsets.symmetric(
        horizontal: compact ? 7 : 8,
        vertical: compact ? 0 : 4,
      ),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(radius),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: fg,
          fontSize: compact ? 11.5 : 12,
          fontWeight: FontWeight.w700,
          height: 1.2,
        ),
      ),
    );
  }
}

/// BREAKING tag: h 26, pad 0 10, r 6, bg #A62916, 11/700, tracking 0.06em.
class BreakingTag extends StatelessWidget {
  const BreakingTag({super.key, this.label = 'BREAKING'});
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: InfactsSize.breakingHeight,
      padding: const EdgeInsets.symmetric(horizontal: 10),
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: InfactsColors.brandDeep,
        borderRadius: BorderRadius.circular(InfactsRadius.breaking),
      ),
      child: Text(
        label,
        style: const TextStyle(
          color: Colors.white,
          fontSize: 11,
          fontWeight: FontWeight.w700,
          letterSpacing: 0.66,
          height: 1.1,
        ),
      ),
    );
  }
}

/// Category chip on hero: 11/700 caps, r 6, pad 6 10, ink fill.
class CategoryChip extends StatelessWidget {
  const CategoryChip({super.key, required this.label});
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: InfactsColors.ink,
        borderRadius: BorderRadius.circular(InfactsRadius.category),
      ),
      child: Text(
        label.toUpperCase(),
        style: const TextStyle(
          color: Colors.white,
          fontSize: 11,
          fontWeight: FontWeight.w700,
          letterSpacing: 0.66,
          height: 1.1,
        ),
      ),
    );
  }
}

/// Blue verified tick — Infacts staff only (#1A73E8).
class StaffTick extends StatelessWidget {
  const StaffTick({super.key, this.size = 16});
  final double size;

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'Verified Infacts staff',
    child: Icon(Icons.verified, size: size, color: InfactsColors.verifiedBlue),
  );
}

/// Grey Contributor label: 10.5/700, #3B3F4A on #ECEDF1, r 5, pad 2 6.
class ContributorLabel extends StatelessWidget {
  const ContributorLabel({super.key, this.label = 'Contributor'});
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        color: InfactsColors.contributorBg,
        borderRadius: BorderRadius.circular(InfactsRadius.contributor),
      ),
      child: Text(
        label,
        style: const TextStyle(
          color: InfactsColors.contributorFg,
          fontSize: 10.5,
          fontWeight: FontWeight.w700,
          height: 1.2,
        ),
      ),
    );
  }
}
