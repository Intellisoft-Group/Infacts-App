import 'package:flutter/material.dart';

import '../tokens.dart';

/// Standard screen header from the design boards: 56 px, white, 1 px bottom
/// border, 44 px back button, Space Grotesk 19–20 title.
class InfactsHeader extends StatelessWidget implements PreferredSizeWidget {
  const InfactsHeader({
    super.key,
    required this.title,
    this.onBack,
    this.actions = const [],
    this.dark = false,
    this.bordered = true,
    this.closeIcon = false,
    this.titleSize = 19,
    this.subtitle,
    this.showBack = true,
    this.background,
  });

  final String title;
  final String? subtitle;
  final VoidCallback? onBack;
  final List<Widget> actions;

  /// White-on-ink header (audio brief, category feed).
  final bool dark;
  final bool bordered;
  final bool closeIcon;
  final double titleSize;
  final bool showBack;
  final Color? background;

  @override
  Size get preferredSize => const Size.fromHeight(56);

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final isDarkTheme = Theme.of(context).brightness == Brightness.dark;
    final useDark = dark || (background == null && isDarkTheme);
    final fg = useDark ? Colors.white : scheme.onSurface;
    final displayStyle = Theme.of(context).textTheme.displayLarge;
    return Material(
      color: background ?? (useDark ? (dark ? Colors.transparent : scheme.surface) : scheme.surface),
      child: SafeArea(
        bottom: false,
        child: Container(
          height: 56,
          padding: const EdgeInsets.symmetric(horizontal: 8),
          decoration: BoxDecoration(
            border: bordered && !useDark
                ? Border(bottom: BorderSide(color: scheme.outlineVariant))
                : null,
          ),
          child: Row(
            children: [
              if (showBack)
                SizedBox(
                  width: 44,
                  height: 44,
                  child: IconButton(
                    padding: EdgeInsets.zero,
                    tooltip: closeIcon ? 'Close' : 'Back',
                    onPressed: onBack ?? () => Navigator.maybePop(context),
                    icon: Icon(
                      closeIcon ? Icons.close : Icons.chevron_left,
                      size: closeIcon ? 22 : 28,
                      color: fg,
                    ),
                  ),
                )
              else
                const SizedBox(width: 12),
              const SizedBox(width: 4),
              Expanded(
                child: subtitle == null
                    ? Text(
                        title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontFamily: displayStyle?.fontFamily,
                            fontFamilyFallback: displayStyle?.fontFamilyFallback ?? InfactsFonts.indic,
                          fontSize: titleSize,
                          fontWeight: FontWeight.w700,
                          color: fg,
                        ),
                      )
                    : Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text(
                            title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontFamily: displayStyle?.fontFamily,
                            fontFamilyFallback: displayStyle?.fontFamilyFallback ?? InfactsFonts.indic,
                              fontSize: titleSize,
                              fontWeight: FontWeight.w700,
                              color: fg,
                            ),
                          ),
                          Text(
                            subtitle!,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 11.5,
                              color: dark
                                  ? InfactsColors.grey200
                                  : InfactsColors.grey600,
                            ),
                          ),
                        ],
                      ),
              ),
              ...actions,
            ],
          ),
        ),
      ),
    );
  }
}

/// 48 x 28 toggle with a 22 px white knob (NotifSettings / Profile).
class InfactsSwitch extends StatelessWidget {
  const InfactsSwitch({super.key, required this.value, this.onChanged});
  final bool value;
  final ValueChanged<bool>? onChanged;

  @override
  Widget build(BuildContext context) => Semantics(
    toggled: value,
    child: GestureDetector(
      onTap: onChanged == null ? null : () => onChanged!(!value),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 150),
        width: 48,
        height: 28,
        decoration: BoxDecoration(
          color: value ? InfactsColors.brand : InfactsColors.grey200,
          borderRadius: BorderRadius.circular(14),
        ),
        child: AnimatedAlign(
          duration: const Duration(milliseconds: 150),
          alignment: value ? Alignment.centerRight : Alignment.centerLeft,
          child: Container(
            width: 22,
            height: 22,
            margin: const EdgeInsets.symmetric(horizontal: 3),
            decoration: const BoxDecoration(
              shape: BoxShape.circle,
              color: Colors.white,
              boxShadow: [
                BoxShadow(
                  color: Color(0x40000000),
                  blurRadius: 3,
                  offset: Offset(0, 1),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

/// "TRENDING NOW" style section label (12/700, tracking .06em, grey).
class SectionLabel extends StatelessWidget {
  const SectionLabel(
    this.text, {
    super.key,
    this.size = 12,
    this.color = InfactsColors.grey600,
    this.tracking = 0.72,
    this.padding = EdgeInsets.zero,
  });
  final String text;
  final double size;
  final Color color;
  final double tracking;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) => Padding(
    padding: padding,
    child: Text(
      text.toUpperCase(),
      style: TextStyle(
        fontSize: size,
        fontWeight: FontWeight.w700,
        letterSpacing: tracking,
        color: color,
      ),
    ),
  );
}

/// White rounded panel with a 1 px line border (r14–16) - the card used all
/// over the explore / account boards.
class InfactsPanel extends StatelessWidget {
  const InfactsPanel({
    super.key,
    required this.child,
    this.padding = EdgeInsets.zero,
    this.radius = 16,
    this.bordered = true,
    this.color,
    this.onTap,
  });
  final Widget child;
  final EdgeInsets padding;
  final double radius;
  final bool bordered;
  /// When null, uses [ColorScheme.surface] so dark mode works.
  final Color? color;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final box = Ink(
      padding: padding,
      decoration: BoxDecoration(
        color: color ?? scheme.surface,
        borderRadius: BorderRadius.circular(radius),
        border: bordered ? Border.all(color: scheme.outline) : null,
      ),
      child: child,
    );
    return Material(
      color: Colors.transparent,
      borderRadius: BorderRadius.circular(radius),
      child: onTap == null
          ? box
          : InkWell(
              borderRadius: BorderRadius.circular(radius),
              onTap: onTap,
              child: box,
            ),
    );
  }
}

/// Segmented control (Saved / Liked / History): ink-grey track, white pill.
class InfactsSegmented extends StatelessWidget {
  const InfactsSegmented({
    super.key,
    required this.labels,
    required this.index,
    required this.onChanged,
  });
  final List<String> labels;
  final int index;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final track = dark ? InfactsColors.darkChip : InfactsColors.contributorBg;
    final pill = scheme.surface;
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: track,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          for (var i = 0; i < labels.length; i++)
            Expanded(
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: () => onChanged(i),
                child: Container(
                  height: 40,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: i == index ? pill : Colors.transparent,
                    borderRadius: BorderRadius.circular(9),
                    boxShadow: i == index
                        ? const [
                            BoxShadow(
                              color: Color(0x1F000000),
                              blurRadius: 3,
                              offset: Offset(0, 1),
                            ),
                          ]
                        : null,
                  ),
                  child: Text(
                    labels[i],
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: scheme.onSurface,
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Small pill used for trending tags / search tabs (h 34, r 17).
class InfactsPill extends StatelessWidget {
  const InfactsPill({
    super.key,
    required this.label,
    this.selected = false,
    this.tint = false,
    this.onTap,
    this.height = 34,
    this.fontSize = 13,
    this.leadingIcon,
  });
  final String label;
  final bool selected;

  /// Brand-tint style (first trending tag).
  final bool tint;
  final VoidCallback? onTap;
  final double height;
  final double fontSize;
  final IconData? leadingIcon;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final bg = selected
        ? InfactsColors.inkAdmin
        : tint
        ? InfactsColors.brandTint
        : scheme.surface;
    final fg = selected
        ? Colors.white
        : tint
        ? InfactsColors.brandDeep
        : scheme.onSurface;
    return GestureDetector(
      onTap: onTap,
      child: Container(
        height: height,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(height / 2),
          border: tint && !selected
              ? null
              : Border.all(
                  color: selected ? InfactsColors.inkAdmin : scheme.outline,
                  width: 1.5,
                ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (leadingIcon != null) ...[
              Icon(leadingIcon, size: fontSize + 1, color: fg),
              const SizedBox(width: 6),
            ],
            Text(
              label,
              style: TextStyle(
                fontSize: fontSize,
                fontWeight: FontWeight.w600,
                color: fg,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
