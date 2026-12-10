import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../models/models.dart';
import '../tokens.dart';
import 'ad_video.dart';
import 'feed_card.dart' show DelayedNetworkHero;

/// API may send `"15"` or `"15s"`; never show a double suffix.
String _formatAdDuration(String raw) {
  final t = raw.trim();
  if (t.isEmpty) return '';
  final bare = t.replaceFirst(RegExp(r's+$', caseSensitive: false), '');
  return bare.isEmpty ? t : '${bare}s';
}

/// In-feed sponsored card (same outer frame as news cards).
///
/// Formats: sponsored, video, carousel, local business, lead form.
/// Bottom footer: avatar + brand name | i, with plain "Sponsored" under the name.
class AdCard extends StatelessWidget {
  const AdCard({
    super.key,
    required this.item,
    this.onCta,
    this.onCall,
    this.onWhatsApp,
    this.onDirections,
    this.onInfo,
    this.onPlay,
    this.onVideoComplete,
    this.onLeadSubmit,
    this.onTileTap,
    this.borderRadius = InfactsRadius.feedCard,
  });

  final FeedItem item;
  final VoidCallback? onCta;
  final VoidCallback? onCall;
  final VoidCallback? onWhatsApp;
  final VoidCallback? onDirections;

  /// "Why am I seeing this ad?" (i) button.
  final VoidCallback? onInfo;
  final VoidCallback? onPlay;

  /// VIDEO completed-view (≥90%) — fire once per card instance.
  final VoidCallback? onVideoComplete;
  final Future<String?> Function(Map<String, String> fields)? onLeadSubmit;
  final void Function(AdTile tile)? onTileTap;
  final double borderRadius;

  @override
  Widget build(BuildContext context) {
    final f = item.adFormat;
    final displayStyle = Theme.of(context).textTheme.displayLarge;
    final tint = item.adTint ?? const Color(0xFFEFE6D8);
    final source = (item.sponsor ?? 'Advertiser')
        .replaceFirst(RegExp(r'^Sponsored\s*·\s*'), '');
    final brand = source.trim().isEmpty ? 'Advertiser' : source.trim();
    final initial = brand[0].toUpperCase();
    final body = item.adBody;
    final showBody = f != AdFormat.carousel && body != null && body.isNotEmpty;
    final showCta = f != AdFormat.local && f != AdFormat.lead;
    final ctaLabel = (item.adCtaLabel ?? '').trim().isNotEmpty
        ? item.adCtaLabel!.trim()
        : 'Learn more';
    final videoUrl = (item.adVideoUrl ?? '').trim();
    final hasVideo = f == AdFormat.video && videoUrl.isNotEmpty;

    return ClipRRect(
      borderRadius: BorderRadius.circular(borderRadius),
      child: Stack(
        fit: StackFit.expand,
        children: [
          ColoredBox(color: tint),
          if (hasVideo)
            InlineAdVideo(
              url: videoUrl,
              poster: item.adImageUrl,
              onFallbackOpen: onPlay,
              onCompleted: onVideoComplete,
            )
          else if (item.adImageUrl != null && item.adImageUrl!.isNotEmpty)
            DelayedNetworkHero(
              url: item.adImageUrl,
              tint: tint,
              markSize: 48,
            )
          else
            const CustomPaint(painter: AdArtPainter()),
          // Gradients (skip heavy bottom wash while video plays — still needed for copy)
          if (!hasVideo) ...[
            const Positioned(
              left: 0,
              right: 0,
              top: 0,
              height: 120,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Color(0x73000000), Color(0x00000000)],
                  ),
                ),
              ),
            ),
            const Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              height: 460,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.bottomCenter,
                    end: Alignment.topCenter,
                    colors: [
                      Color(0xD9000000),
                      Color(0x99000000),
                      Color(0x00000000),
                    ],
                    stops: [0, 0.45, 1],
                  ),
                ),
              ),
            ),
          ] else ...[
            const Positioned(
              left: 0,
              right: 0,
              top: 0,
              height: 100,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Color(0x66000000), Color(0x00000000)],
                  ),
                ),
              ),
            ),
            const Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              height: 220,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.bottomCenter,
                    end: Alignment.topCenter,
                    colors: [Color(0xCC000000), Color(0x00000000)],
                  ),
                ),
              ),
            ),
          ],
          // Bottom block — Instagram-style brand footer (avatar + name | i, Sponsored under name)
          Positioned(
            left: 20,
            right: 20,
            bottom: 22,
            child: LayoutBuilder(
              builder: (context, c) => FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.bottomLeft,
                  child: SizedBox(
                    width: c.maxWidth,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        if (f == AdFormat.carousel) ...[
                          SizedBox(
                            height: 84 + 7 + 9 + 17 + 17,
                            child: ListView(
                              scrollDirection: Axis.horizontal,
                              children: [
                                for (final t in item.adTiles)
                                  _Tile(tile: t, onTap: onTileTap == null ? null : () => onTileTap!(t)),
                              ],
                            ),
                          ),
                          const SizedBox(height: 10),
                        ],
                        // Instagram-style: avatar + name | i, Sponsored under name — above headline
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.center,
                          children: [
                            Container(
                              width: 36,
                              height: 36,
                              alignment: Alignment.center,
                              decoration: const BoxDecoration(
                                shape: BoxShape.circle,
                                color: Colors.white,
                              ),
                              child: Text(
                                initial,
                                style: const TextStyle(
                                  color: InfactsColors.inkAdmin,
                                  fontSize: 14,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    brand,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 14,
                                      fontWeight: FontWeight.w700,
                                      height: 1.2,
                                    ),
                                  ),
                                  const SizedBox(height: 1),
                                  const Text(
                                    'Sponsored',
                                    style: TextStyle(
                                      color: Color(0xD9FFFFFF),
                                      fontSize: 12,
                                      fontWeight: FontWeight.w500,
                                      height: 1.2,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            if (onInfo != null) ...[
                              const SizedBox(width: 8),
                              _RoundIcon(label: 'i', onTap: onInfo),
                            ],
                          ],
                        ),
                        const SizedBox(height: 10),
                        Text(
                          item.adTitle ?? '',
                          style: TextStyle(
                            fontFamily: displayStyle?.fontFamily,
                            fontFamilyFallback: displayStyle?.fontFamilyFallback ?? InfactsFonts.indic,
                            fontSize: 27,
                            height: 1.18,
                            letterSpacing: -0.27,
                            fontWeight: FontWeight.w700,
                            color: Colors.white,
                            shadows: const [
                              Shadow(
                                color: Color(0x59000000),
                                blurRadius: 8,
                                offset: Offset(0, 1),
                              ),
                            ],
                          ),
                        ),
                        if (showBody) ...[
                          const SizedBox(height: 10),
                          Text(
                            body,
                            style: const TextStyle(
                              fontSize: 14.5,
                              height: 1.5,
                              color: Color(0xE0FFFFFF),
                            ),
                          ),
                        ],
                        if (f == AdFormat.video &&
                            (item.adDuration ?? '').trim().isNotEmpty) ...[
                          const SizedBox(height: 8),
                          Align(
                            alignment: Alignment.centerLeft,
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 4,
                              ),
                              decoration: BoxDecoration(
                                color: const Color(0x99000000),
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Text(
                                _formatAdDuration(item.adDuration!),
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                          ),
                        ],
                        if (f == AdFormat.lead) ...[
                          const SizedBox(height: 10),
                          _LeadAdActions(
                            sponsor: source,
                            fields: item.adLeadFields.isEmpty
                                ? const ['name', 'phone']
                                : item.adLeadFields,
                            fieldLabels: item.adLeadFieldLabels,
                            requiredKeys: item.adLeadRequired,
                            consentText: item.adConsentText,
                            learnMoreLabel: ctaLabel,
                            thankYou: item.adThankYou,
                            onLearnMore: onCta,
                            onLeadSubmit: onLeadSubmit,
                          ),
                        ],
                        if (showCta) ...[
                          const SizedBox(height: 10),
                          _WhiteButton(label: '$ctaLabel ›', onTap: onCta),
                        ],
                        if (f == AdFormat.local) ...[
                          Row(
                            children: [
                              Expanded(
                                child: _WhiteButton(
                                  label: 'Call',
                                  onTap: onCall ?? onCta,
                                  fontSize: 14,
                                  enabled: (item.adPhone ?? '').trim().isNotEmpty ||
                                      onCall != null ||
                                      onCta != null,
                                  dimmed: (item.adPhone ?? '').trim().isEmpty,
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: _WhiteButton(
                                  label: 'WhatsApp',
                                  onTap: onWhatsApp ?? onCta,
                                  bg: InfactsColors.whatsapp,
                                  fg: Colors.white,
                                  fontSize: 14,
                                  enabled: (item.adWhatsapp ?? item.adPhone ?? '')
                                          .trim()
                                          .isNotEmpty ||
                                      onWhatsApp != null ||
                                      onCta != null,
                                  dimmed: (item.adWhatsapp ?? item.adPhone ?? '')
                                      .trim()
                                      .isEmpty,
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: _WhiteButton(
                                  label: 'Directions',
                                  onTap: onDirections ?? onCta,
                                  bg: (item.adMapsUrl ?? '').trim().isEmpty
                                      ? Colors.transparent
                                      : const Color(0x2EFFFFFF),
                                  fg: Colors.white,
                                  border: const Color(0xB3FFFFFF),
                                  fontSize: 14,
                                  enabled: (item.adMapsUrl ?? '').trim().isNotEmpty ||
                                      onDirections != null ||
                                      onCta != null,
                                  dimmed: (item.adMapsUrl ?? '').trim().isEmpty,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ],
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

class _RoundIcon extends StatelessWidget {
  const _RoundIcon({this.icon, this.label, this.onTap});
  final IconData? icon;
  final String? label;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => GestureDetector(
    onTap: onTap,
    child: Container(
      width: 40,
      height: 40,
      alignment: Alignment.center,
      decoration: const BoxDecoration(
        shape: BoxShape.circle,
        color: Color(0x73000000),
      ),
      child: icon != null
          ? Icon(icon, color: Colors.white, size: 18)
          : Text(
              label ?? '',
              style: const TextStyle(
                color: Colors.white,
                fontSize: 16,
                fontWeight: FontWeight.w700,
              ),
            ),
    ),
  );
}

class _Tile extends StatelessWidget {
  const _Tile({required this.tile, this.onTap});
  final AdTile tile;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => GestureDetector(
    onTap: onTap,
    child: Container(
      width: 118,
      margin: const EdgeInsets.only(right: 8),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            height: 84,
            width: double.infinity,
            child: tile.imageUrl != null && tile.imageUrl!.isNotEmpty
                ? DelayedNetworkHero(url: tile.imageUrl, tint: tile.tint, markSize: 22)
                : ColoredBox(color: tile.tint),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(9, 7, 9, 9),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  tile.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: InfactsColors.inkAdmin,
                  ),
                ),
                Text(
                  tile.price,
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                    color: InfactsColors.inkAdmin,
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

class _WhiteButton extends StatelessWidget {
  const _WhiteButton({
    required this.label,
    this.onTap,
    this.bg = Colors.white,
    this.fg = InfactsColors.inkAdmin,
    this.border,
    this.fontSize = 15,
    this.enabled = true,
    this.dimmed = false,
  });
  final String label;
  final VoidCallback? onTap;
  final Color bg;
  final Color fg;
  final Color? border;
  final double fontSize;
  final bool enabled;
  final bool dimmed;

  @override
  Widget build(BuildContext context) => Opacity(
    opacity: dimmed ? 0.45 : 1,
    child: Material(
      color: bg,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: enabled ? onTap : null,
        child: Container(
          height: 50,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            border: border == null ? null : Border.all(color: border!, width: 1.5),
          ),
          child: Text(
            label,
            style: TextStyle(
              color: fg,
              fontSize: fontSize,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
      ),
    ),
  );
}

/// Lead ad card: Enquire + Learn more side by side; form opens in a sheet.
class _LeadAdActions extends StatefulWidget {
  const _LeadAdActions({
    required this.sponsor,
    required this.fields,
    required this.learnMoreLabel,
    this.fieldLabels = const {},
    this.requiredKeys = const {},
    this.consentText,
    this.thankYou,
    this.onLearnMore,
    this.onLeadSubmit,
  });

  final String sponsor;
  final List<String> fields;
  final Map<String, String> fieldLabels;
  final Set<String> requiredKeys;
  final String? consentText;
  final String? thankYou;
  final String learnMoreLabel;
  final VoidCallback? onLearnMore;
  final Future<String?> Function(Map<String, String> fields)? onLeadSubmit;

  @override
  State<_LeadAdActions> createState() => _LeadAdActionsState();
}

class _LeadAdActionsState extends State<_LeadAdActions> {
  String? _submittedThanks;

  Future<void> _openForm() async {
    if (_submittedThanks != null) return;
    final thanks = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(18)),
      ),
      builder: (ctx) => _LeadFormSheet(
        sponsor: widget.sponsor,
        fields: widget.fields,
        fieldLabels: widget.fieldLabels,
        requiredKeys: widget.requiredKeys,
        consentText: widget.consentText,
        fallbackThanks: widget.thankYou,
        onSubmit: widget.onLeadSubmit,
      ),
    );
    if (!mounted || thanks == null || thanks.isEmpty) return;
    setState(() => _submittedThanks = thanks);
  }

  @override
  Widget build(BuildContext context) {
    if (_submittedThanks != null) {
      return Text(
        _submittedThanks!,
        style: const TextStyle(fontSize: 14, height: 1.4, color: Color(0xE0FFFFFF)),
      );
    }
    return Row(
      children: [
        Expanded(
          child: _WhiteButton(
            label: 'Enquire ›',
            onTap: widget.onLeadSubmit == null ? null : _openForm,
            fontSize: 14,
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: _WhiteButton(
            label: '${widget.learnMoreLabel} ›',
            onTap: widget.onLearnMore,
            bg: Colors.transparent,
            fg: Colors.white,
            border: const Color(0xB3FFFFFF),
            fontSize: 14,
          ),
        ),
      ],
    );
  }
}

class _LeadFormSheet extends StatefulWidget {
  const _LeadFormSheet({
    required this.sponsor,
    required this.fields,
    this.fieldLabels = const {},
    this.requiredKeys = const {},
    this.consentText,
    this.fallbackThanks,
    this.onSubmit,
  });

  final String sponsor;
  final List<String> fields;
  final Map<String, String> fieldLabels;
  final Set<String> requiredKeys;
  final String? consentText;
  final String? fallbackThanks;
  final Future<String?> Function(Map<String, String> fields)? onSubmit;

  @override
  State<_LeadFormSheet> createState() => _LeadFormSheetState();
}

class _LeadFormSheetState extends State<_LeadFormSheet> {
  bool _consent = false;
  bool _busy = false;
  String? _error;
  late final Map<String, TextEditingController> _ctrls = {
    for (final f in widget.fields) f: TextEditingController(),
  };

  @override
  void dispose() {
    for (final c in _ctrls.values) {
      c.dispose();
    }
    super.dispose();
  }

  String _label(String key) {
    final custom = widget.fieldLabels[key]?.trim();
    if (custom != null && custom.isNotEmpty) return custom;
    switch (key) {
      case 'name':
        return 'Full name';
      case 'phone':
        return 'Mobile number';
      case 'email':
        return 'Email';
      case 'city':
        return 'City';
      case 'pincode':
        return 'PIN code';
      case 'company':
        return 'Company / shop';
      case 'whatsapp':
        return 'WhatsApp number';
      case 'message':
        return 'Message';
      default:
        if (key.isEmpty) return 'Field';
        return key[0].toUpperCase() + key.substring(1).replaceAll('_', ' ');
    }
  }

  Future<void> _submit() async {
    if (_busy || widget.onSubmit == null) return;
    if (!_consent) {
      setState(() => _error = 'Please agree to share your details.');
      return;
    }
    final payload = <String, String>{};
    for (final e in _ctrls.entries) {
      final v = e.value.text.trim();
      if (v.isNotEmpty) payload[e.key.trim().toLowerCase()] = v;
    }
    for (final key in widget.requiredKeys) {
      if ((payload[key] ?? '').isEmpty) {
        setState(() => _error = '${_label(key)} is required.');
        return;
      }
    }
    if (payload.isEmpty) {
      setState(() => _error = 'Fill in at least one field.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final msg = await widget.onSubmit!(payload);
      if (!mounted) return;
      Navigator.of(context).pop(
        msg ?? widget.fallbackThanks ?? 'Thanks — we will call you back.',
      );
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = 'Could not send. Try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.viewInsetsOf(context).bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: bottom),
      child: SafeArea(
        top: false,
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 10, 20, 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  margin: const EdgeInsets.only(bottom: 14),
                  decoration: BoxDecoration(
                    color: const Color(0xFFD0D3DA),
                    borderRadius: BorderRadius.circular(99),
                  ),
                ),
              ),
              Text(
                'Enquire with ${widget.sponsor}',
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                  color: InfactsColors.inkAdmin,
                ),
              ),
              const SizedBox(height: 6),
              const Text(
                'Share a few details and the advertiser will get back to you.',
                style: TextStyle(fontSize: 13.5, height: 1.4, color: Color(0xFF5C6370)),
              ),
              const SizedBox(height: 16),
              for (final key in widget.fields) ...[
                Text(
                  widget.requiredKeys.contains(key) ? '${_label(key)} *' : _label(key),
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: InfactsColors.inkAdmin,
                  ),
                ),
                const SizedBox(height: 6),
                TextField(
                  controller: _ctrls[key],
                  style: const TextStyle(
                    fontSize: 15.5,
                    fontWeight: FontWeight.w500,
                    color: InfactsColors.inkAdmin,
                  ),
                  keyboardType: key == 'phone' || key == 'whatsapp' || key == 'pincode'
                      ? TextInputType.phone
                      : key == 'email'
                          ? TextInputType.emailAddress
                          : key == 'message'
                              ? TextInputType.multiline
                              : TextInputType.text,
                  minLines: key == 'message' ? 3 : 1,
                  maxLines: key == 'message' ? 4 : 1,
                  decoration: InputDecoration(
                    hintText: _label(key),
                    filled: true,
                    fillColor: const Color(0xFFF3F4F7),
                    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                      borderSide: BorderSide.none,
                    ),
                  ),
                ),
                const SizedBox(height: 12),
              ],
              InkWell(
                onTap: () => setState(() => _consent = !_consent),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SizedBox(
                      width: 22,
                      height: 22,
                      child: Checkbox(
                        value: _consent,
                        onChanged: (v) => setState(() => _consent = v ?? false),
                        activeColor: InfactsColors.brand,
                        materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        visualDensity: VisualDensity.compact,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        widget.consentText?.trim().isNotEmpty == true
                            ? widget.consentText!
                            : 'Share my details with ${widget.sponsor} for this offer only',
                        style: const TextStyle(
                          fontSize: 13,
                          height: 1.4,
                          color: Color(0xFF3A3F4B),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              if (_error != null) ...[
                const SizedBox(height: 10),
                Text(
                  _error!,
                  style: const TextStyle(fontSize: 13, color: InfactsColors.brand, fontWeight: FontWeight.w600),
                ),
              ],
              const SizedBox(height: 14),
              _WhiteButton(
                label: _busy ? 'Sending…' : 'Submit enquiry ›',
                onTap: _busy ? null : _submit,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Abstract "advertiser creative" artwork (390 x 720 viewBox).
class AdArtPainter extends CustomPainter {
  const AdArtPainter();

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 390, size.height / 720);
    const full = Rect.fromLTWH(0, 0, 390, 720);
    canvas.drawRect(
      full,
      Paint()
        ..shader = const RadialGradient(
          center: Alignment(0.4, -0.5),
          radius: 0.7,
          colors: [Color(0x8CFFFFFF), Color(0x00FFFFFF)],
        ).createShader(full),
    );
    canvas.drawCircle(
      const Offset(290, 170),
      92,
      Paint()..color = const Color(0x59FFFFFF),
    );
    canvas.save();
    canvas.translate(145, 255);
    canvas.rotate(-8 * math.pi / 180);
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        const Rect.fromLTWH(-75, -105, 150, 210),
        const Radius.circular(18),
      ),
      Paint()..color = const Color(0x1414161C),
    );
    canvas.restore();
    canvas.save();
    canvas.translate(235, 310);
    canvas.rotate(6 * math.pi / 180);
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        const Rect.fromLTWH(-85, -100, 170, 200),
        const Radius.circular(20),
      ),
      Paint()..color = const Color(0x66FFFFFF),
    );
    canvas.restore();
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
