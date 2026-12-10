import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../tokens.dart';
import 'brand.dart';

/// Feed top bar (Main.dc.html / ArchiveFeed.dc.html): logo + wordmark, then
/// calendar / search / bell with unread **count** badge when unreadCount > 0.
class FeedTopBar extends StatelessWidget {
  const FeedTopBar({
    super.key,
    this.onCalendar,
    this.onSearch,
    this.onBell,
    @Deprecated('Use unreadCount') this.hasUnread = false,
    this.unreadCount = 0,
    this.archiveDate,
    this.archiveCount,
    this.onBack,
    this.dark = true,
  });

  final VoidCallback? onCalendar;
  final VoidCallback? onSearch;
  final VoidCallback? onBell;
  final bool hasUnread;
  /// Unread notifications — badge shown only when > 0 (and not archive).
  final int unreadCount;
  final DateTime? archiveDate;
  final int? archiveCount;
  final VoidCallback? onBack;
  final bool dark;

  bool get isArchive => archiveDate != null;

  int get _badgeCount {
    if (unreadCount > 0) return unreadCount;
    // Legacy callers that still pass hasUnread:true without a count.
    return hasUnread ? 1 : 0;
  }

  @override
  Widget build(BuildContext context) {
    final displayStyle = Theme.of(context).textTheme.displayLarge;
    final fg = dark ? Colors.white : InfactsColors.inkAdmin;
    final badge = !isArchive ? _badgeCount : 0;
    return SizedBox(
      height: 48,
      child: Padding(
        padding: const EdgeInsets.only(left: 16, right: 6),
        child: Row(
          children: [
            if (isArchive) ...[
              _IconBtn(
                tooltip: 'Back to today',
                onTap: onBack,
                color: fg,
                child: Icon(Icons.chevron_left, size: 28, color: fg),
              ),
              const SizedBox(width: 2),
              Expanded(
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: onCalendar,
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            DateFormat('EEE, d MMM').format(archiveDate!),
                            style: TextStyle(
                              fontFamily: displayStyle?.fontFamily,
                              fontFamilyFallback:
                                  displayStyle?.fontFamilyFallback ?? InfactsFonts.indic,
                              fontSize: 16,
                              fontWeight: FontWeight.w700,
                              color: fg,
                            ),
                          ),
                          const SizedBox(width: 4),
                          Icon(Icons.expand_more, size: 18, color: fg),
                        ],
                      ),
                      if (archiveCount != null)
                        Text(
                          '$archiveCount stories from this day',
                          style: const TextStyle(
                            fontSize: 11.5,
                            color: InfactsColors.grey200,
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ] else ...[
              InfactsNavBrand.lockup(onDark: dark),
              const Spacer(),
              _IconBtn(
                tooltip: 'Pick a day',
                onTap: onCalendar,
                color: fg,
                child: Icon(Icons.calendar_month_outlined, size: 22, color: fg),
              ),
            ],
            _IconBtn(
              tooltip: 'Search',
              onTap: onSearch,
              color: fg,
              child: Icon(Icons.search, size: 22, color: fg),
            ),
            _IconBtn(
              tooltip: 'Notifications',
              onTap: onBell,
              color: fg,
              badgeCount: badge,
              badgeBorder: dark ? InfactsColors.feedCanvas : Colors.white,
              child: Icon(Icons.notifications_none, size: 22, color: fg),
            ),
          ],
        ),
      ),
    );
  }
}

class _IconBtn extends StatelessWidget {
  const _IconBtn({
    required this.child,
    required this.tooltip,
    required this.color,
    this.onTap,
    this.badgeCount = 0,
    this.badgeBorder = InfactsColors.feedCanvas,
  });
  final Widget child;
  final String tooltip;
  final Color color;
  final VoidCallback? onTap;
  final int badgeCount;
  final Color badgeBorder;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        label: tooltip,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: SizedBox(
            width: 44,
            height: 44,
            child: Stack(
              clipBehavior: Clip.none,
              alignment: Alignment.center,
              children: [
                child,
                if (badgeCount > 0)
                  Positioned(
                    top: 6,
                    right: 6,
                    child: Container(
                      constraints: const BoxConstraints(minWidth: 16, minHeight: 16),
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      decoration: BoxDecoration(
                        color: InfactsColors.brand,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: badgeBorder, width: 1.5),
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        badgeCount > 9 ? '9+' : '$badgeCount',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 9,
                          fontWeight: FontWeight.w700,
                          height: 1,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      );
}

/// Opens the 30-day archive calendar (ArchivePicker.dc.html).
///
/// Returns the chosen date (date-only). Picking today returns today.
Future<DateTime?> showArchivePicker(
  BuildContext context, {
  DateTime? selected,
  DateTime? today,
}) =>
    showModalBottomSheet<DateTime>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => ArchiveCalendarSheet(selected: selected, today: today),
    );

class ArchiveCalendarSheet extends StatefulWidget {
  const ArchiveCalendarSheet({super.key, this.selected, this.today});
  final DateTime? selected;
  final DateTime? today;

  @override
  State<ArchiveCalendarSheet> createState() => _ArchiveCalendarSheetState();
}

class _ArchiveCalendarSheetState extends State<ArchiveCalendarSheet> {
  late final DateTime _today;
  late final DateTime _first;
  late DateTime _sel;

  static DateTime _d(DateTime d) => DateTime(d.year, d.month, d.day);

  @override
  void initState() {
    super.initState();
    _today = _d(widget.today ?? DateTime.now());
    _first = _today.subtract(const Duration(days: 29));
    _sel = _d(widget.selected ?? _today);
  }

  bool _same(DateTime a, DateTime b) =>
      a.year == b.year && a.month == b.month && a.day == b.day;

  @override
  Widget build(BuildContext context) {
    final displayStyle = Theme.of(context).textTheme.displayLarge;
    final offset = _first.weekday % 7; // Sunday-first grid
    final cells = ((offset + 30 + 6) ~/ 7) * 7;
    final start = _first.subtract(Duration(days: offset));
    final isToday = _same(_sel, _today);
    final range =
        '${DateFormat('d MMM').format(_first)} \u2013 ${DateFormat('d MMM').format(_today)}';

    return Container(
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      padding: EdgeInsets.fromLTRB(
        18,
        10,
        18,
        22 + MediaQuery.paddingOf(context).bottom,
      ),
      child: SafeArea(
        top: false,
        bottom: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: InfactsColors.chipBorder,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: 14),
            Text(
              'Read an earlier day',
              style: TextStyle(
                fontFamily: displayStyle?.fontFamily,
                fontFamilyFallback:
                    displayStyle?.fontFamilyFallback ?? InfactsFonts.indic,
                fontSize: 20,
                fontWeight: FontWeight.w700,
                color: InfactsColors.inkAdmin,
              ),
            ),
            const SizedBox(height: 3),
            Text(
              'Any day in the last 30 days \u00B7 $range',
              style: const TextStyle(fontSize: 13, color: InfactsColors.grey600),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                for (final l in const ['S', 'M', 'T', 'W', 'T', 'F', 'S'])
                  Expanded(
                    child: Center(
                      child: Text(
                        l,
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: InfactsColors.grey400,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 6),
            for (var r = 0; r < cells ~/ 7; r++)
              Padding(
                padding: EdgeInsets.only(bottom: r == cells ~/ 7 - 1 ? 0 : 6),
                child: Row(
                  children: [
                    for (var c = 0; c < 7; c++)
                      Expanded(
                        child: Padding(
                          padding: EdgeInsets.only(left: c == 0 ? 0 : 6),
                          child: _cell(start.add(Duration(days: r * 7 + c))),
                        ),
                      ),
                  ],
                ),
              ),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              height: 52,
              child: FilledButton(
                onPressed: () => Navigator.pop(context, _sel),
                style: FilledButton.styleFrom(
                  backgroundColor: InfactsColors.brand,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(InfactsRadius.button),
                  ),
                  textStyle: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                child: Text(
                  isToday
                      ? "Show today's news"
                      : 'Show news from ${DateFormat('EEE, d MMM').format(_sel)}',
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _cell(DateTime d) {
    final enabled = !d.isBefore(_first) && !d.isAfter(_today);
    final on = _same(d, _sel) && enabled;
    final today = _same(d, _today);
    final showMonth = enabled && (d.day == 1 || _same(d, _first));
    final fg = !enabled
        ? InfactsColors.grey400
        : on
            ? Colors.white
            : InfactsColors.inkAdmin;
    return GestureDetector(
      onTap: enabled ? () => setState(() => _sel = d) : null,
      child: Container(
        height: 46,
        decoration: BoxDecoration(
          color: !enabled
              ? Colors.transparent
              : on
                  ? InfactsColors.brand
                  : InfactsColors.canvas,
          borderRadius: BorderRadius.circular(12),
          border: today && !on
              ? Border.all(color: InfactsColors.inkAdmin, width: 1.5)
              : null,
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(
              '${d.day}',
              style: TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w700,
                height: 1.1,
                color: fg,
              ),
            ),
            if (showMonth)
              Text(
                DateFormat('MMM').format(d).toUpperCase(),
                style: TextStyle(
                  fontSize: 8,
                  fontWeight: FontWeight.w700,
                  height: 1,
                  color: on ? Colors.white70 : InfactsColors.grey600,
                ),
              ),
          ],
        ),
      ),
    );
  }
}
