import 'package:flutter/material.dart';

import '../tokens.dart';

class InfactsTab {
  const InfactsTab({
    required this.label,
    this.icon,
    this.activeIcon,
    this.customIcon,
  }) : assert(icon != null || customIcon != null);

  final String label;
  final IconData? icon;
  final IconData? activeIcon;

  /// Custom glyph (e.g. Feed document icon). Receives color, size, selected.
  final Widget Function(Color color, double size, bool selected)? customIcon;
}

/// Document/list Feed tab icon (Main.dc.html).
class InfactsFeedTabIcon extends StatelessWidget {
  const InfactsFeedTabIcon({
    super.key,
    required this.color,
    this.size = 22,
    this.selected = false,
  });
  final Color color;
  final double size;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    return CustomPaint(
      size: Size(size, size),
      painter: _FeedDocPainter(color, stroke: selected ? 2.0 : 1.8),
    );
  }
}

class _FeedDocPainter extends CustomPainter {
  _FeedDocPainter(this.color, {required this.stroke});
  final Color color;
  final double stroke;

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.shortestSide / 24;
    final p = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke * s
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    final r = RRect.fromRectAndRadius(
      Rect.fromLTWH(5 * s, 3 * s, 14 * s, 18 * s),
      Radius.circular(2 * s),
    );
    canvas.drawRRect(r, p);
    canvas.drawLine(Offset(8 * s, 8 * s), Offset(16 * s, 8 * s), p);
    canvas.drawLine(Offset(8 * s, 12 * s), Offset(16 * s, 12 * s), p);
    canvas.drawLine(Offset(8 * s, 16 * s), Offset(13 * s, 16 * s), p);
  }

  @override
  bool shouldRepaint(covariant _FeedDocPainter old) =>
      old.color != color || old.stroke != stroke;
}

/// Bottom tab bar — unified [InfactsSize.tabBar] (68) + bottom inset on all tabs.
///
/// When [centerAction] is set (reporter app "+", design RNav) the bar follows
/// the reporter spec: 58 px row, five equal columns, centre "+" button 44×32
/// radius 10 in brand red, 11 px labels, active colour #C2321C (weight 650 →
/// w600/700) and inactive #5B6070. [onChanged] is not fired for the "+"; use
/// [onCenterTap].
class InfactsTabBar extends StatelessWidget {
  const InfactsTabBar({
    super.key,
    required this.tabs,
    required this.currentIndex,
    required this.onChanged,
    this.centerAction = false,
    this.onCenterTap,
    this.showHomeIndicator = false,
    this.feedStyle = false,
    this.feedStyleDark = false,
  }) : assert(!centerAction || tabs.length == 4, 'centerAction needs 4 tabs');

  final List<InfactsTab> tabs;
  final int currentIndex;
  final ValueChanged<int> onChanged;
  final bool centerAction;
  final VoidCallback? onCenterTap;

  /// Feed-canvas chrome (colors only) — height matches other tabs.
  final bool feedStyle;

  /// Use the dark card surface (#1A1C22) with [feedStyle].
  final bool feedStyleDark;

  /// Draws the 134×5 home-indicator pill (design preview on desktop/web where
  /// the OS draws none). Only used by the [centerAction] variant.
  final bool showHomeIndicator;

  /// Reporter RNav geometry.
  static const double reporterRowHeight = 58;
  static const Size centerButtonSize = Size(44, 32);
  static const double centerButtonRadius = 10;

  @override
  Widget build(BuildContext context) {
    if (centerAction) return _buildReporter(context);
    final isDark =
        feedStyle || Theme.of(context).brightness == Brightness.dark;
    final bottomInset = MediaQuery.paddingOf(context).bottom;
    final items = <Widget>[];
    for (var i = 0; i < tabs.length; i++) {
      items.add(Expanded(child: _tab(context, i, inkDark: feedStyleDark)));
    }
    final darkSurface = feedStyle
        ? feedStyleDark
        : (isDark && Theme.of(context).brightness == Brightness.dark);
    return Container(
      height: InfactsSize.tabBar + bottomInset,
      decoration: BoxDecoration(
        color: darkSurface ? InfactsColors.darkSurface : Colors.white,
        border: Border(
          top: BorderSide(
            color: darkSurface ? InfactsColors.darkLine : InfactsColors.line,
          ),
        ),
      ),
      padding: EdgeInsets.only(bottom: bottomInset),
      child: Row(children: items),
    );
  }

  // ---- reporter variant (RNav) ------------------------------------------

  static const _rBorder = Color(0xFFE6E8EC);

  Widget _buildReporter(BuildContext context) {
    final bottomInset = MediaQuery.paddingOf(context).bottom;
    final items = <Widget>[];
    for (var i = 0; i < tabs.length; i++) {
      if (i == 2) items.add(Expanded(child: _center()));
      items.add(Expanded(child: _reporterTab(i)));
    }
    final double bottom;
    if (bottomInset > 0) {
      bottom = bottomInset;
    } else {
      // 8 gap + 5 indicator + 12 breathing room => 84 px bar overall.
      bottom = showHomeIndicator ? 25 : 12;
    }
    return Container(
      decoration: const BoxDecoration(
        color: Colors.white,
        border: Border(top: BorderSide(color: _rBorder)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          SizedBox(
            height: reporterRowHeight,
            child: Row(children: items),
          ),
          SizedBox(
            height: bottom,
            child: showHomeIndicator && bottomInset == 0
                ? const Align(
                    alignment: Alignment.topCenter,
                    child: Padding(
                      padding: EdgeInsets.only(top: 8),
                      child: SizedBox(
                        width: 134,
                        height: 5,
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            color: InfactsColors.ink,
                            borderRadius: BorderRadius.all(Radius.circular(3)),
                          ),
                        ),
                      ),
                    ),
                  )
                : null,
          ),
        ],
      ),
    );
  }

  Widget _center() => Center(
    child: Semantics(
      button: true,
      label: 'New story',
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onCenterTap,
        child: Container(
          width: centerButtonSize.width,
          height: centerButtonSize.height,
          decoration: BoxDecoration(
            color: InfactsColors.brand,
            borderRadius: BorderRadius.circular(centerButtonRadius),
          ),
          child: const Icon(Icons.add, color: Colors.white, size: 22),
        ),
      ),
    ),
  );

  Widget _reporterTab(int i) {
    final t = tabs[i];
    final selected = i == currentIndex;
    final color = selected ? InfactsColors.brandText : InfactsColors.grey600;
    return InkWell(
      onTap: () => onChanged(i),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          _tabGlyph(t, color, selected),
          const SizedBox(height: 3),
          Text(
            t.label,
            maxLines: 1,
            softWrap: false,
            style: TextStyle(
              color: color,
              fontSize: 11,
              height: 1.2,
              fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
            ),
          ),
        ],
      ),
    );
  }

  // ---- default variant ----------------------------------------------------

  Widget _tabGlyph(InfactsTab t, Color color, bool selected) {
    if (t.customIcon != null) return t.customIcon!(color, 22, selected);
    return Icon(
      selected ? (t.activeIcon ?? t.icon!) : t.icon!,
      color: color,
      size: 22,
    );
  }

  Widget _tab(BuildContext context, int i, {bool inkDark = false}) {
    final t = tabs[i];
    final selected = i == currentIndex;
    final dark = inkDark || Theme.of(context).brightness == Brightness.dark;
    final idle = dark ? InfactsColors.darkSub : InfactsColors.grey600;
    final color = selected ? InfactsColors.brand : idle;
    return InkWell(
      onTap: () => onChanged(i),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        mainAxisSize: MainAxisSize.min,
        children: [
          _tabGlyph(t, color, selected),
          const SizedBox(height: 3),
          Text(
            t.label,
            maxLines: 1,
            softWrap: false,
            overflow: TextOverflow.fade,
            style: TextStyle(
              color: color,
              fontSize: 11,
              fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}
