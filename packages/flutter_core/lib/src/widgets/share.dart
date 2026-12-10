import 'dart:async';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../tokens.dart';
import 'brand.dart';
import 'feed_card.dart';

/// Content of a story shared as an image card.
class ShareData {
  const ShareData({
    required this.headline,
    required this.body,
    required this.link,
    this.imageUrl,
    this.category,
    this.authorName,
    this.authorAvatarUrl,
    this.authorDesignation,
    this.placeLabel,
    this.dateLabel,
    this.isStaff = true,
    this.timeLabel,
    this.kind = FeedCardKind.news,
  });

  final String headline;
  final String body;
  final String link;
  final String? imageUrl;
  final String? category;
  final String? authorName;
  final String? authorAvatarUrl;
  final String? authorDesignation;
  final String? placeLabel;
  final String? dateLabel;
  final bool isStaff;
  final String? timeLabel;
  final FeedCardKind kind;

  /// Share-image body trimmed so headline+body stay ≤ 60 whitespace words.
  String get body60 => fitCardBody(headline, body);
}

/// Professional press share image: logo, story, reporter, place, date, QR.
class ShareImageCard extends StatelessWidget {
  const ShareImageCard({super.key, required this.data});
  final ShareData data;

  static const double width = 390;
  static const double height = 844;

  @override
  Widget build(BuildContext context) {
    final displayStyle = Theme.of(context).textTheme.displayLarge;
    final name = data.authorName ?? 'Infacts Desk';
    final designation = (data.authorDesignation ?? '').trim();
    final place = (data.placeLabel ?? '').trim();
    final date = (data.dateLabel ?? data.timeLabel ?? '').trim();
    return SizedBox(
      width: width,
      height: height,
      child: ColoredBox(
        color: Colors.white,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(
              color: InfactsColors.feedCanvas,
              height: 64,
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: const Align(
                alignment: Alignment.centerLeft,
                child: InfactsLogo(size: 30, onDark: true),
              ),
            ),
            SizedBox(
              height: 210,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  DelayedNetworkHero(
                    url: data.imageUrl,
                    tint: InfactsColors.brandTint,
                  ),
                  const Positioned(
                    left: 0,
                    right: 0,
                    bottom: 0,
                    child: IgnorePointer(
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            begin: Alignment.topCenter,
                            end: Alignment.bottomCenter,
                            colors: [
                              Color(0x00000000),
                              Color(0x99000000),
                              Color(0xCC000000),
                            ],
                            stops: [0.0, 0.45, 1.0],
                          ),
                        ),
                        child: SizedBox(height: 88),
                      ),
                    ),
                  ),
                  Positioned(
                    left: 12,
                    right: 12,
                    bottom: 10,
                    child: _ShareHeroMeta(
                      name: name,
                      avatarUrl: data.authorAvatarUrl,
                      staff: data.isStaff,
                      designation: designation,
                      location: cardPlaceName(place.isEmpty ? null : place),
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 18, 20, 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if ((data.category ?? '').isNotEmpty) ...[
                      Text(
                        data.category!.toUpperCase(),
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 0.6,
                          color: InfactsColors.brandText,
                        ),
                      ),
                      const SizedBox(height: 8),
                    ],
                    Text(
                      softBreakLongTokens(data.headline, maxRun: 8, every: 5),
                      maxLines: 4,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontFamily: displayStyle?.fontFamily,
                        fontFamilyFallback:
                            displayStyle?.fontFamilyFallback ?? InfactsFonts.indic,
                        fontSize: 24,
                        height: 1.2,
                        fontWeight: FontWeight.w700,
                        color: InfactsColors.ink,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      data.body60,
                      maxLines: 8,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 15,
                        height: 1.45,
                        color: InfactsColors.slate,
                      ),
                    ),
                    const Spacer(),
                    if (date.isNotEmpty)
                      Align(
                        alignment: Alignment.centerRight,
                        child: Text(
                          date,
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w600,
                            color: InfactsColors.grey600,
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ),
            Container(
              color: InfactsColors.brand,
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Read the full story on Infacts',
                          style: TextStyle(
                            fontFamily: displayStyle?.fontFamily,
                            fontFamilyFallback: displayStyle?.fontFamilyFallback ?? InfactsFonts.indic,
                            fontSize: 16,
                            height: 1.2,
                            fontWeight: FontWeight.w700,
                            color: Colors.white,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          data.link,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: Color(0xE6FFFFFF),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 14),
                  Container(
                    width: 76,
                    height: 76,
                    padding: const EdgeInsets.all(7),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: QrImageView(
                      data: data.link,
                      padding: EdgeInsets.zero,
                      backgroundColor: Colors.white,
                      eyeStyle: const QrEyeStyle(
                        eyeShape: QrEyeShape.square,
                        color: InfactsColors.inkAdmin,
                      ),
                      dataModuleStyle: const QrDataModuleStyle(
                        dataModuleShape: QrDataModuleShape.square,
                        color: InfactsColors.inkAdmin,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Renders the widget under [key] (a [RepaintBoundary]) into PNG bytes.
Future<Uint8List?> captureWidgetPng(
  GlobalKey key, {
  double pixelRatio = 3,
}) async {
  final ctx = key.currentContext;
  if (ctx == null) return null;
  final boundary = ctx.findRenderObject() as RenderRepaintBoundary?;
  if (boundary == null) return null;
  final image = await boundary.toImage(pixelRatio: pixelRatio);
  final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
  return bytes?.buffer.asUint8List();
}

/// Off-screen-capable wrapper that paints a [ShareImageCard] inside a
/// [RepaintBoundary] so it can be exported as PNG via [captureWidgetPng].
class ShareImageCapture extends StatelessWidget {
  const ShareImageCapture({
    super.key,
    required this.boundaryKey,
    required this.data,
  });
  final GlobalKey boundaryKey;
  final ShareData data;

  @override
  Widget build(BuildContext context) => RepaintBoundary(
    key: boundaryKey,
    child: ShareImageCard(data: data),
  );
}

enum ShareTarget { whatsapp, status, facebook, copyLink, more }

/// Opens the share sheet (Share.dc.html). [onTarget] is invoked after the
/// sheet closes; [onGenerateImage] gets called for image-based targets.
Future<void> showShareSheet(
  BuildContext context, {
  required ShareData data,
  required FutureOr<void> Function(ShareTarget target, GlobalKey imageKey)
  onTarget,
}) => showModalBottomSheet<void>(
  context: context,
  isScrollControlled: true,
  backgroundColor: Colors.transparent,
  barrierColor: const Color(0x8C000000),
  builder: (ctx) => ShareSheet(
    data: data,
    // Handler runs while the sheet (and its image boundary) is still mounted.
    onTarget: (t, key) async {
      await onTarget(t, key);
      if (ctx.mounted) Navigator.pop(ctx);
    },
  ),
);

class ShareSheet extends StatefulWidget {
  const ShareSheet({super.key, required this.data, required this.onTarget});
  final ShareData data;
  final FutureOr<void> Function(ShareTarget target, GlobalKey imageKey)
  onTarget;

  @override
  State<ShareSheet> createState() => _ShareSheetState();
}

class _ShareSheetState extends State<ShareSheet> {
  final _key = GlobalKey();

  @override
  Widget build(BuildContext context) {
    final displayStyle = Theme.of(context).textTheme.displayLarge;
    const scale = 108 / ShareImageCard.width;
    Widget target(
      ShareTarget t,
      String label,
      Widget icon,
      Color bg,
      Color fg,
    ) => Expanded(
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => widget.onTarget(t, _key),
        child: Column(
          children: [
            Container(
              width: 52,
              height: 52,
              decoration: BoxDecoration(color: bg, shape: BoxShape.circle),
              child: Center(child: icon),
            ),
            const SizedBox(height: 7),
            Text(
              label,
              maxLines: 1,
              style: const TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w600,
                color: InfactsColors.slate,
              ),
            ),
          ],
        ),
      ),
    );

    return Container(
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      padding: EdgeInsets.fromLTRB(
        20,
        10,
        20,
        28 + MediaQuery.paddingOf(context).bottom,
      ),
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
          const SizedBox(height: 16),
          Text(
            'Share this story',
            style: TextStyle(
              fontFamily: displayStyle?.fontFamily,
                            fontFamilyFallback: displayStyle?.fontFamilyFallback ?? InfactsFonts.indic,
              fontSize: 19,
              fontWeight: FontWeight.w700,
              color: InfactsColors.inkAdmin,
            ),
          ),
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: InfactsColors.canvas,
              borderRadius: BorderRadius.circular(16),
            ),
            child: Row(
              children: [
                Container(
                  width: 108,
                  height: ShareImageCard.height * scale,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(12),
                    boxShadow: const [
                      BoxShadow(
                        color: Color(0x40000000),
                        blurRadius: 14,
                        offset: Offset(0, 4),
                      ),
                    ],
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: FittedBox(
                    fit: BoxFit.fill,
                    child: ShareImageCapture(
                      boundaryKey: _key,
                      data: widget.data,
                    ),
                  ),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Shared as an image card',
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                          color: InfactsColors.inkAdmin,
                        ),
                      ),
                      const SizedBox(height: 5),
                      const Text(
                        'Image with the Infacts logo and a link to the full '
                        'story.',
                        style: TextStyle(
                          fontSize: 12.5,
                          height: 1.4,
                          color: InfactsColors.grey600,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        widget.data.link,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: InfactsColors.brandDeep,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              target(
                ShareTarget.whatsapp,
                'WhatsApp',
                const _ShareStrokeIcon(_ShareStrokeKind.whatsapp, Color(0xFF14532D)),
                const Color(0xFFDDF5E4),
                const Color(0xFF14532D),
              ),
              target(
                ShareTarget.status,
                'Status',
                const _ShareStrokeIcon(_ShareStrokeKind.status, Color(0xFF14532D)),
                const Color(0xFFDDF5E4),
                const Color(0xFF14532D),
              ),
              target(
                ShareTarget.facebook,
                'Facebook',
                const _ShareStrokeIcon(_ShareStrokeKind.facebook, Color(0xFF1E4E8C)),
                const Color(0xFFE5EEFB),
                const Color(0xFF1E4E8C),
              ),
              target(
                ShareTarget.copyLink,
                'Copy link',
                const _ShareStrokeIcon(_ShareStrokeKind.copyLink, InfactsColors.inkAdmin),
                InfactsColors.contributorBg,
                InfactsColors.inkAdmin,
              ),
              target(
                ShareTarget.more,
                'More',
                const _ShareStrokeIcon(_ShareStrokeKind.more, InfactsColors.inkAdmin),
                InfactsColors.contributorBg,
                InfactsColors.inkAdmin,
              ),
            ],
          ),
          const SizedBox(height: 18),
          SizedBox(
            width: double.infinity,
            height: 48,
            child: OutlinedButton(
              onPressed: () => Navigator.pop(context),
              style: OutlinedButton.styleFrom(
                foregroundColor: InfactsColors.inkAdmin,
                side: const BorderSide(
                  color: InfactsColors.chipBorder,
                  width: 1.5,
                ),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(InfactsRadius.button),
                ),
                textStyle: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                ),
              ),
              child: const Text('Cancel'),
            ),
          ),
        ],
      ),
    );
  }
}

/// Reporter + location on the share-image hero (matches FeedCard strip).
class _ShareHeroMeta extends StatelessWidget {
  const _ShareHeroMeta({
    required this.name,
    required this.staff,
    required this.designation,
    required this.location,
    this.avatarUrl,
  });
  final String name;
  final String? avatarUrl;
  final bool staff;
  final String designation;
  final String location;

  @override
  Widget build(BuildContext context) {
    const ink = Colors.white;
    const muted = Color(0xCCFFFFFF);
    final trimmed = name.trim();
    final initial = trimmed.isNotEmpty ? trimmed.substring(0, 1).toUpperCase() : '?';
    return Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        Expanded(
          child: Row(
            children: [
              CircleAvatar(
                radius: 14,
                backgroundColor: InfactsColors.ink,
                backgroundImage:
                    (avatarUrl ?? '').isNotEmpty ? NetworkImage(avatarUrl!) : null,
                child: (avatarUrl ?? '').isEmpty
                    ? Text(
                        initial,
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w700,
                          fontSize: 12,
                        ),
                      )
                    : null,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w700,
                              color: ink,
                              height: 1.2,
                            ),
                          ),
                        ),
                        if (staff) ...[
                          const SizedBox(width: 6),
                          const Icon(Icons.verified, size: 14, color: Color(0xFF6EC1FF)),
                        ],
                      ],
                    ),
                    if (designation.isNotEmpty) ...[
                      const SizedBox(height: 2),
                      Text(
                        designation,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 11.5, color: muted, height: 1.2),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
        if (location.isNotEmpty) ...[
          const SizedBox(width: 10),
          Flexible(
            child: Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                const Icon(Icons.location_on_outlined, size: 13, color: muted),
                const SizedBox(width: 3),
                Flexible(
                  child: Text(
                    location,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.right,
                    style: const TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w600,
                      color: ink,
                      height: 1.2,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ],
    );
  }
}

enum _ShareStrokeKind { whatsapp, status, facebook, copyLink, more }

/// Stroke glyphs from Share.dc.html (not Material filled icons).
class _ShareStrokeIcon extends StatelessWidget {
  const _ShareStrokeIcon(this.kind, this.color);
  final _ShareStrokeKind kind;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return CustomPaint(
      size: const Size(20, 20),
      painter: _ShareStrokePainter(kind, color),
    );
  }
}

class _ShareStrokePainter extends CustomPainter {
  _ShareStrokePainter(this.kind, this.color);
  final _ShareStrokeKind kind;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.shortestSide / 24;
    final p = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.9 * s
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    switch (kind) {
      case _ShareStrokeKind.whatsapp:
        // Bubble with tail: M4 5h16v11H9l-5 4z
        final path = Path()
          ..moveTo(4 * s, 5 * s)
          ..lineTo(20 * s, 5 * s)
          ..lineTo(20 * s, 16 * s)
          ..lineTo(9 * s, 16 * s)
          ..lineTo(4 * s, 20 * s)
          ..close();
        canvas.drawPath(path, p);
      case _ShareStrokeKind.status:
        canvas.drawCircle(Offset(12 * s, 12 * s), 9 * s, p..strokeWidth = 1.9 * s);
        // Dashed outer is approximated by full circle; inner solid.
        canvas.drawCircle(Offset(12 * s, 12 * s), 4 * s, p);
      case _ShareStrokeKind.facebook:
        final fb = Path()
          ..moveTo(14 * s, 8 * s)
          ..lineTo(17 * s, 8 * s)
          ..lineTo(17 * s, 4 * s)
          ..lineTo(14 * s, 4 * s)
          ..cubicTo(11.8 * s, 4 * s, 10 * s, 5.8 * s, 10 * s, 8 * s)
          ..lineTo(10 * s, 11 * s)
          ..lineTo(7 * s, 11 * s)
          ..lineTo(7 * s, 15 * s)
          ..lineTo(10 * s, 15 * s)
          ..lineTo(10 * s, 21 * s)
          ..lineTo(14 * s, 21 * s)
          ..lineTo(14 * s, 15 * s)
          ..lineTo(17 * s, 15 * s)
          ..lineTo(18 * s, 11 * s)
          ..lineTo(14 * s, 11 * s)
          ..lineTo(14 * s, 8 * s);
        canvas.drawPath(fb, p);
      case _ShareStrokeKind.copyLink:
        // Simplified link loops
        canvas.drawOval(Rect.fromCenter(center: Offset(9 * s, 15 * s), width: 8 * s, height: 8 * s), p);
        canvas.drawOval(Rect.fromCenter(center: Offset(15 * s, 9 * s), width: 8 * s, height: 8 * s), p);
      case _ShareStrokeKind.more:
        canvas.drawCircle(Offset(5 * s, 12 * s), 1.2 * s, p..style = PaintingStyle.fill);
        canvas.drawCircle(Offset(12 * s, 12 * s), 1.2 * s, p);
        canvas.drawCircle(Offset(19 * s, 12 * s), 1.2 * s, p);
    }
  }

  @override
  bool shouldRepaint(covariant _ShareStrokePainter old) =>
      old.kind != kind || old.color != color;
}
