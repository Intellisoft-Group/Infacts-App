import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../models/models.dart';
import '../tokens.dart';
import 'basics.dart';
import 'brand.dart';

/// "12 min ago" style relative time.
String timeAgo(DateTime? t, {DateTime? now}) {
  if (t == null) return '';
  final d = (now ?? DateTime.now()).difference(t.toLocal());
  // Clock skew / bad publishedAt must never read as "just now".
  if (d.isNegative) return formatStoryDate(t);
  if (d.inMinutes < 1) return 'just now';
  if (d.inMinutes < 60) return '${d.inMinutes} min ago';
  if (d.inHours < 24) return '${d.inHours} h ago';
  if (d.inDays < 30) return '${d.inDays} d ago';
  return '${(d.inDays / 30).floor()} mo ago';
}

const _months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/// Absolute story date: `27 November 2026`.
String formatStoryDate(DateTime? t) {
  if (t == null) return '';
  final local = t.toLocal();
  return '${local.day} ${_months[local.month - 1]} ${local.year}';
}

final _pinSuffix = RegExp(r'\s*[-–—,]?\s*\d{6}\s*$');

/// Soft whitespace-word ceiling (server hard rule is graphemes).
const kCardMaxWords = 70;

/// Combined headline+body grapheme cap (matches server MAX_CARD_GRAPHEMES).
const kCardMaxGraphemes = 360;

/// Soft headline max (~2–3 Indic lines); matches server MAX_HEAD_GRAPHEMES.
const kCardMaxHeadGraphemes = 85;

/// Hard cap on body lines (3-line headlines leave room for ~7 body lines).
const kCardMaxBodyLines = 7;

/// Trailing joiners/punct stripped at word-budget cuts (all languages).
final _trailPunct = RegExp(r'[,:;.\-–—|।॥۔。！？!?…]+$');

bool _endsWithSoftSemi(String text) {
  var t = text.trimRight();
  const closers = '"\'”’»)]}';
  while (t.isNotEmpty && closers.contains(t[t.length - 1])) {
    t = t.substring(0, t.length - 1).trimRight();
  }
  return t.endsWith(';');
}

/// True for URLs / emails / long ASCII runs — never for Indic words.
bool _isAsciiSoftBreakToken(String token) {
  if (token.isEmpty) return false;
  final lower = token.toLowerCase();
  if (lower.contains('://') || lower.contains('www.') || token.contains('@')) {
    return true;
  }
  // Mostly printable ASCII → safe to soft-wrap; Telugu/Hindi stay untouched.
  var ascii = 0;
  for (final r in token.runes) {
    if (r >= 0x20 && r <= 0x7E) ascii++;
  }
  return ascii >= (token.runes.length * 0.85).ceil();
}

/// Soft-wrap long Latin/URL tokens only (display). Never split Indic words.
String softBreakLongTokens(String text, {int maxRun = 10, int every = 6}) {
  final trimmed = text.trim();
  if (trimmed.isEmpty) return text;
  return trimmed
      .split(RegExp(r'\s+'))
      .map((token) {
        final chars = token.characters;
        if (chars.length <= maxRun || !_isAsciiSoftBreakToken(token))
          return token;
        final buf = StringBuffer();
        var i = 0;
        for (final g in chars) {
          if (i > 0 && i % every == 0) buf.write('\u200B');
          buf.write(g);
          i++;
        }
        return buf.toString();
      })
      .join(' ');
}

List<String> _cardWords(String text) =>
    text.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();

int _graphemeLen(String text) =>
    text.replaceAll(RegExp(r'\s+'), ' ').trim().characters.length;

final _strongStop = RegExp(r'[.!?।॥۔。！？]');
final _danglingHeadTail = RegExp(
  r'^(the|a|an|of|to|in|for|on|at|by|from|with|and|or|as|is|are|was|were|be|been|that|this|these|those|into|onto|over|under|about|after|before|की|के|का|को|से|ने|में|पर|और|या|నుంచి|లో|కు|మరియు|ఒక|ఈ|ఆ)$',
  caseSensitive: false,
);

int _lastSentenceEndIndex(String text) {
  var last = -1;
  for (final m in _strongStop.allMatches(text)) {
    last = m.start;
  }
  return last;
}

int _extendPastClosing(String text, int stopIndex) {
  var end = stopIndex + 1;
  while (end < text.length && RegExp(r'''["'”’»)\]\}]''').hasMatch(text[end])) {
    end += 1;
  }
  return end;
}

bool _endsWithSentenceStop(String text) =>
    RegExp(r'''[.!?।॥۔。！？]["'”’»)\]\}]*$''').hasMatch(text.trim());

/// Trim body by graphemes so headline+body stay within [maxGraphemes].
/// Prefers a sentence end inside the budget — never appends "…".
String _trimBodyByGraphemes(String headline, String body, int maxGraphemes) {
  final head = headline.trim();
  final b = body.trim();
  if (_graphemeLen('$head $b') <= maxGraphemes) return b;
  final budget = math.max(
    0,
    maxGraphemes -
        _graphemeLen(head) -
        (head.isNotEmpty && b.isNotEmpty ? 1 : 0),
  );
  if (budget <= 0) return '';
  final chars = b.characters;
  if (chars.length <= budget) return b;
  var cut = chars.take(budget).toString().trim();
  final minKeep = (budget * 0.35).floor();
  final sentAt = _lastSentenceEndIndex(cut);
  if (sentAt >= minKeep) {
    return cut.substring(0, _extendPastClosing(cut, sentAt)).trim();
  }
  final soft = cut.lastIndexOf(';');
  if (soft >= minKeep) {
    return cut.substring(0, _extendPastClosing(cut, soft)).trim();
  }
  final sp = cut.lastIndexOf(' ');
  if (sp >= (budget * 0.55).floor()) cut = cut.substring(0, sp).trim();
  return cut.replaceAll(_trailPunct, '').trim();
}

/// Keep only complete sentences. Mid-clause with no stop → empty (server parity).
String _tidyTruncatedBody(String body) {
  final raw = body.trim();
  if (raw.isEmpty) return raw;
  var core = raw
      .replaceAll(RegExp(r'…+$'), '')
      .replaceAll(RegExp(r'\.{3,}$'), '')
      .trim();
  if (core.isEmpty) return '';

  if (!_endsWithSentenceStop(core) && !_endsWithSoftSemi(core)) {
    final last = _lastSentenceEndIndex(core);
    if (last >= 0) {
      core = core.substring(0, _extendPastClosing(core, last)).trim();
    } else {
      final soft = core.indexOf(';');
      if (soft >= 0) {
        core = core.substring(0, _extendPastClosing(core, soft)).trim();
      } else {
        return '';
      }
    }
  }

  final ends = <int>[];
  for (final m in _strongStop.allMatches(core)) {
    ends.add(m.start);
  }
  if (ends.isEmpty) {
    final soft = core.indexOf(';');
    if (soft >= 0) {
      return core.substring(0, _extendPastClosing(core, soft)).trim();
    }
    return '';
  }
  final keepThrough = ends.length <= 2 ? ends.last : ends[1];
  return core.substring(0, _extendPastClosing(core, keepThrough)).trim();
}

String _firstCompleteSentenceBody(String body) {
  final b = body.replaceAll(RegExp(r'\s+'), ' ').trim();
  if (b.isEmpty) return '';
  final ends = <int>[];
  for (final m in _strongStop.allMatches(b)) {
    ends.add(m.start);
  }
  if (ends.isEmpty) {
    final soft = b.indexOf(';');
    if (soft >= 0) return b.substring(0, _extendPastClosing(b, soft)).trim();
    return '';
  }
  return b.substring(0, _extendPastClosing(b, ends.first)).trim();
}

bool _isCompleteBodyClause(String text) {
  final t = text.trim();
  if (t.isEmpty) return false;
  if (_endsWithSentenceStop(t)) return true;
  if (_endsWithSoftSemi(t)) return true;
  return _strongStop.hasMatch(t);
}

/// Reseal complete sentences only — never invent a period on a stub.
String _ensureBodyMark(String body) {
  var b = body.replaceAll(RegExp(r'\s+'), ' ').trim();
  if (b.isEmpty) return b;
  b = b.replaceAll(RegExp(r'…+'), '').replaceAll(RegExp(r'\.{3,}'), '').trim();
  final ends = <int>[];
  for (final m in _strongStop.allMatches(b)) {
    ends.add(m.start);
  }
  if (ends.isEmpty) return '';

  final parts = <String>[];
  var start = 0;
  for (final idx in ends) {
    final end = _extendPastClosing(b, idx);
    var chunk = b.substring(start, idx).trim();
    chunk = chunk.replaceAll(RegExp(r'[,:|\-–—…]+$'), '').trim();
    if (chunk.isNotEmpty) {
      final closer = chunk.contains(RegExp(r'[\u0900-\u097F]')) ? '।' : '.';
      parts.add('$chunk$closer');
    }
    start = end;
    if (parts.length >= 2) break;
  }
  return parts.join(' ').trim();
}

String _stripDanglingHeadlineTail(String headline) {
  var words = _cardWords(headline.replaceAll(_trailPunct, '').trim());
  while (words.length > 3) {
    final last = words.last.replaceAll(_trailPunct, '').trim();
    if (last.isEmpty || !_danglingHeadTail.hasMatch(last)) break;
    words = words.sublist(0, words.length - 1);
  }
  return words.join(' ').replaceAll(_trailPunct, '').trim();
}

String _trimWords(String text, int limit, {bool ellipsis = false}) {
  final w = _cardWords(text);
  if (w.length <= limit) return text.trim();
  if (limit <= 0) return '';
  final joined = w.take(limit).join(' ').replaceAll(_trailPunct, '');
  if (ellipsis) return joined;
  return joined;
}

String _trimHeadlineByGraphemes(String headline, int maxHeadGraphemes) {
  final h = headline.trim();
  if (_graphemeLen(h) <= maxHeadGraphemes) return h;
  final chars = h.characters;
  var cut = chars.take(maxHeadGraphemes).toString().trim();
  final sp = cut.lastIndexOf(' ');
  if (sp >= (maxHeadGraphemes * 0.5).floor()) cut = cut.substring(0, sp).trim();
  return _stripDanglingHeadlineTail(cut.replaceAll(_trailPunct, ''));
}

int _combinedGraphemeLen(String headline, String body) {
  final h = headline.trim();
  final b = body.trim();
  if (h.isEmpty && b.isEmpty) return 0;
  if (h.isEmpty) return _graphemeLen(b);
  if (b.isEmpty) return _graphemeLen(h);
  return _graphemeLen('$h $b');
}

/// Fit headline+body to word soft ceiling + hard grapheme cap (server parity).
({String headline, String body}) fitCardEdition(
  String headline,
  String body, {
  int maxTotal = kCardMaxWords,
  int maxGraphemes = kCardMaxGraphemes,
}) {
  var h = headline.trim().replaceAll(RegExp(r'\s+'), ' ');
  var b = body.trim().replaceAll(RegExp(r'\s+'), ' ');
  final originalBody = b;

  final maxHeadWords = math.min(14, math.max(4, (maxTotal * 0.25).floor()));
  if (_cardWords(h).length > maxHeadWords) {
    h = _stripDanglingHeadlineTail(_trimWords(h, maxHeadWords, ellipsis: true));
  }

  final bodyBudget = math.max(0, maxTotal - _cardWords(h).length);
  if (_cardWords(b).length > bodyBudget) {
    b = _trimWords(b, bodyBudget, ellipsis: true);
  }
  while (_cardWords(h).length + _cardWords(b).length > maxTotal &&
      _cardWords(b).isNotEmpty) {
    b = _trimWords(b, _cardWords(b).length - 1, ellipsis: true);
  }
  while (_cardWords(h).length + _cardWords(b).length > maxTotal &&
      _cardWords(h).length > 4) {
    h = _stripDanglingHeadlineTail(
      _trimWords(h, _cardWords(h).length - 1, ellipsis: true),
    );
  }

  final maxHeadGraphemes = math.min(
    kCardMaxHeadGraphemes,
    math.max(40, (maxGraphemes * 0.4).floor()),
  );
  h = _trimHeadlineByGraphemes(h, maxHeadGraphemes);

  b = _trimBodyByGraphemes(h, b, maxGraphemes);
  b = _tidyTruncatedBody(b);
  b = _trimBodyByGraphemes(h, b, maxGraphemes);
  b = _tidyTruncatedBody(b);
  b = b
      .replaceAll(RegExp(r'…+$'), '')
      .replaceAll(RegExp(r'\.{3,}$'), '')
      .trim();

  if (b.isEmpty) {
    final one = _firstCompleteSentenceBody(originalBody);
    if (_isCompleteBodyClause(one) &&
        _combinedGraphemeLen(h, one) <= maxGraphemes) {
      b = one;
    }
  }

  while (_combinedGraphemeLen(h, b) > maxGraphemes &&
      _cardWords(h).length > 3) {
    h = _stripDanglingHeadlineTail(
      _trimWords(h, _cardWords(h).length - 1, ellipsis: true),
    );
    b = _trimBodyByGraphemes(h, b, maxGraphemes);
    b = _tidyTruncatedBody(b);
  }

  b = _ensureBodyMark(b);
  var guard = 0;
  while (_combinedGraphemeLen(h, b) > maxGraphemes &&
      _cardWords(b).length > 1 &&
      guard < 12) {
    final before = b;
    b = _trimBodyByGraphemes(h, b, maxGraphemes);
    b = _tidyTruncatedBody(b);
    if (_combinedGraphemeLen(h, b) > maxGraphemes) {
      final one = _firstCompleteSentenceBody(b);
      b = one.isNotEmpty && _isCompleteBodyClause(one) && one != b
          ? one
          : _tidyTruncatedBody(_trimBodyByGraphemes(h, b, maxGraphemes));
    }
    b = _ensureBodyMark(b);
    if (b == before) break;
    guard += 1;
  }

  return (headline: h, body: b);
}

/// Trim [body] so headline+body stay within word + grapheme budgets.
String fitCardBody(
  String headline,
  String body, {
  int maxTotal = kCardMaxWords,
  int maxGraphemes = kCardMaxGraphemes,
}) {
  final fitted = fitCardEdition(
    headline,
    body,
    maxTotal: maxTotal,
    maxGraphemes: maxGraphemes,
  );
  return softBreakLongTokens(fitted.body);
}

/// Card hero place: name only, no PIN / postal code.
String cardPlaceName(String? raw) {
  var s = (raw ?? '').trim();
  if (s.isEmpty) return '';
  s = s.replaceAll(_pinSuffix, '').trim();
  // Prefer last path segment if a hierarchy was passed ("… › Town").
  if (s.contains('›')) {
    s = s.split('›').last.trim();
  } else if (s.contains('>')) {
    s = s.split('>').last.trim();
  }
  return s.replaceAll(_pinSuffix, '').trim();
}

/// Per-category placeholder tints used by Card.dc.html / Discover.dc.html.
Color categoryTint(String? category) {
  switch ((category ?? '').trim().toLowerCase()) {
    case 'politics':
    case 'elections':
      return const Color(0xFFF3D3CC);
    case 'sports':
      return const Color(0xFFC9DCEF);
    case 'technology':
    case 'tech':
    case 'agriculture':
      return const Color(0xFFDDEFE3);
    case 'jobs':
      return const Color(0xFFE4F3F1);
    case 'cinema':
    case 'business':
      return const Color(0xFFEFE3F6);
    case 'health':
      return const Color(0xFFFDEEEA);
    case 'education':
      return const Color(0xFFD5E6F7);
    case 'weather':
    case 'local':
      return const Color(0xFFFCEFC7);
    default:
      return const Color(0xFFF6D9C9);
  }
}

/// Card variants from Card.dc.html (`kind`).
enum FeedCardKind { news, breaking, live, video, poll }

/// The Infacts news card, built to Card.dc.html:
///
///  * hero: no category chip; BREAKING / LIVE status chip top-left only
///  * BREAKING / LIVE use `brandDeep` and a 4 px bar under the hero
///  * headline Space Grotesk 18/24 bold, body 15.5/25
///  * body row: date only (card-only — no publisher "Read full story" link)
///  * footer: like / dislike / comment / save / share / more only
class FeedCard extends StatelessWidget {
  const FeedCard({
    super.key,
    required this.headline,
    required this.body,
    this.imageUrl,
    this.category,
    this.authorName = 'Infacts Desk',
    this.authorAvatarUrl,
    this.authorDesignation,
    this.isStaff = true,
    this.timeLabel = '',
    this.dateLabel = '',
    this.locationName,
    this.sourceUrl,
    this.kind = FeedCardKind.news,
    this.breaking = false,
    this.liked = false,
    this.disliked = false,
    this.saved = false,
    this.readMoreLabel,
    this.videoDuration,
    this.pollOptions = const [],
    this.pollVotes,
    this.tint,
    this.dark,
    this.onReadFull,
    this.onLike,
    this.onDislike,
    this.onComment,
    this.onSave,
    this.onShare,
    this.onMore,
    this.onAuthorTap,
    this.onPlay,
    this.borderRadius = InfactsRadius.feedCard,
    this.heroHeight = InfactsSize.heroHeight,
    this.showFooter = true,
    this.hero,
  });

  /// Builds a card from a [Story] in the given [language].
  factory FeedCard.fromStory(
    Story story, {
    Key? key,
    String language = 'en',
    String? readMoreLabel,
    String? timeLabel,
    bool? dark,
    VoidCallback? onReadFull,
    VoidCallback? onLike,
    VoidCallback? onDislike,
    VoidCallback? onComment,
    VoidCallback? onSave,
    VoidCallback? onShare,
    VoidCallback? onMore,
    VoidCallback? onAuthorTap,
    VoidCallback? onPlay,
    double borderRadius = InfactsRadius.feedCard,
    bool showFooter = true,
  }) => FeedCard(
    key: key,
    headline: story.headline(language),
    body: story.body(language),
    imageUrl: story.heroUrl,
    category: story.categoryName,
    authorName: story.authorName ?? 'Infacts Desk',
    authorAvatarUrl: story.authorAvatarUrl,
    authorDesignation: story.authorDesignation,
    isStaff: story.isStaffAuthored,
    timeLabel:
        timeLabel ??
        (story.kind == StoryKind.live
            ? 'Updated ${timeAgo(story.publishedAt ?? story.createdAt)}'
            : timeAgo(story.publishedAt ?? story.createdAt)),
    dateLabel: formatStoryDate(story.publishedAt ?? story.createdAt),
    locationName: story.locationName,
    sourceUrl: story.sourceUrl,
    kind: switch (story.kind) {
      StoryKind.live => FeedCardKind.live,
      StoryKind.video => FeedCardKind.video,
      StoryKind.poll => FeedCardKind.poll,
      StoryKind.breaking => FeedCardKind.breaking,
      _ => story.breaking ? FeedCardKind.breaking : FeedCardKind.news,
    },
    liked: story.liked,
    disliked: story.disliked,
    saved: story.saved,
    readMoreLabel: readMoreLabel,
    videoDuration: story.videoDuration,
    pollOptions: story.pollOptions,
    pollVotes: story.pollVotes,
    dark: dark,
    onReadFull: onReadFull,
    onLike: onLike,
    onDislike: onDislike,
    onComment: onComment,
    onSave: onSave,
    onShare: onShare,
    onMore: onMore,
    onAuthorTap: onAuthorTap,
    onPlay: onPlay,
    borderRadius: borderRadius,
    showFooter: showFooter,
  );

  final String headline;
  final String body;
  final String? imageUrl;
  final String? category;
  final String authorName;
  final String? authorAvatarUrl;
  final String? authorDesignation;
  final bool isStaff;
  final String timeLabel;

  /// Absolute date on the read/date row (`27 November 2026`).
  final String dateLabel;
  final String? locationName;
  final String? sourceUrl;
  final FeedCardKind kind;

  /// Legacy flag: same as `kind: FeedCardKind.breaking`.
  final bool breaking;
  final bool liked;
  final bool disliked;
  final bool saved;
  final String? readMoreLabel;
  final String? videoDuration;
  final List<PollOption> pollOptions;
  final String? pollVotes;
  final Color? tint;

  /// Force dark/light surface; defaults to the ambient theme.
  final bool? dark;
  final VoidCallback? onReadFull;
  final VoidCallback? onLike;
  final VoidCallback? onDislike;
  final VoidCallback? onComment;
  final VoidCallback? onSave;
  final VoidCallback? onShare;
  final VoidCallback? onMore;
  final VoidCallback? onAuthorTap;
  final VoidCallback? onPlay;
  final double borderRadius;
  final double heroHeight;
  final bool showFooter;

  /// Optional hero widget that replaces the image / placeholder
  /// (e.g. a locally captured photo in the reporter preview).
  final Widget? hero;

  FeedCardKind get _kind =>
      breaking && kind == FeedCardKind.news ? FeedCardKind.breaking : kind;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = dark ?? theme.brightness == Brightness.dark;
    final th = _CardTheme.of(isDark);
    final displayStyle = theme.textTheme.displayLarge;
    final k = _kind;
    final hasBar = k == FeedCardKind.breaking || k == FeedCardKind.live;
    final cat = (category ?? '').trim();
    // Show "Read full story" only when desk set a sourceUrl and a handler is wired.
    final hasLink = (sourceUrl ?? '').trim().isNotEmpty && onReadFull != null;
    final label = readMoreLabel ?? 'Read full story';
    final tintColor = tint ?? categoryTint(cat);
    // BREAKING / LIVE replace the place label in the hero meta slot.
    final place = (k == FeedCardKind.breaking || k == FeedCardKind.live)
        ? (k == FeedCardKind.live ? 'LIVE' : 'BREAKING')
        : cardPlaceName(locationName);
    final showDateRow = hasLink || dateLabel.isNotEmpty;

    // Isolate the card's raster from the flip transform so it is not repainted
    // every frame while the flap moves.
    return RepaintBoundary(
      child: ClipRRect(
        // Sharp top corners; rounded bottom only (desk/news card shape).
        borderRadius: BorderRadius.vertical(
          top: Radius.zero,
          bottom: Radius.circular(borderRadius > 0 ? 16 : 0),
        ),
        clipBehavior: Clip.antiAlias,
        child: ColoredBox(
          color: th.bg,
          child: LayoutBuilder(
            builder: (context, c) {
              // Reserve room for ~7 body lines + 3-line head + date/footer.
              final heroH = c.maxHeight.isFinite
                  ? math.max(150.0, math.min(heroHeight, c.maxHeight - 290))
                  : heroHeight;
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  SizedBox(
                    height: heroH,
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        hero ??
                            _Hero(url: imageUrl, tint: tintColor, dark: isDark),
                        if (k == FeedCardKind.video) ...[
                          Center(
                            child: GestureDetector(
                              onTap: onPlay,
                              child: Container(
                                width: 48,
                                height: 48,
                                decoration: const BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: Color(0xC714161C),
                                  boxShadow: [
                                    BoxShadow(
                                      color: Color(0x4D000000),
                                      blurRadius: 16,
                                      offset: Offset(0, 6),
                                    ),
                                  ],
                                ),
                                child: const Icon(
                                  Icons.play_arrow_rounded,
                                  color: Colors.white,
                                  size: 28,
                                ),
                              ),
                            ),
                          ),
                          if (videoDuration != null)
                            Positioned(
                              right: 10,
                              top: 10,
                              child: _OverlayPill(
                                text: videoDuration!,
                                bg: const Color(0xC714161C),
                                fg: Colors.white,
                                size: 11,
                                pad: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 4,
                                ),
                              ),
                            ),
                        ],
                        // Status lives in the place slot (BREAKING/LIVE) + thin bar — no hero chip.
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
                        // Reporter strip stays on the image (bottom of hero only).
                        Positioned(
                          left: 12,
                          right: 12,
                          bottom: 8,
                          child: _HeroMetaStrip(
                            name: authorName,
                            avatarUrl: authorAvatarUrl,
                            staff: isStaff,
                            designation: authorDesignation ?? '',
                            location: place,
                            onAuthorTap: onAuthorTap,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (hasBar)
                    Container(height: 4, color: InfactsColors.brandDeep),
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(20, 14, 20, 0),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          // Cap at 3 headline lines; body ≤7 lines (server grapheme model).
                          Builder(
                            builder: (context) {
                              final fitted = fitCardEdition(headline, body);
                              return Text(
                                softBreakLongTokens(
                                  fitted.headline,
                                  maxRun: 8,
                                  every: 5,
                                ),
                                maxLines: 3,
                                overflow: TextOverflow.ellipsis,
                                softWrap: true,
                                style: (displayStyle ?? const TextStyle())
                                    .copyWith(
                                      fontSize: 18,
                                      height: 24 / 18,
                                      letterSpacing: -0.2,
                                      fontWeight: FontWeight.w700,
                                      color: th.ink,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                              );
                            },
                          ),
                          const SizedBox(height: 8),
                          if (k == FeedCardKind.poll)
                            _Poll(options: pollOptions, votes: pollVotes)
                          else
                            Expanded(
                              child: LayoutBuilder(
                                builder: (context, bc) {
                                  // Match cardBody 15.5/25. Keep slack so Indic glyphs
                                  // never paint past the footer (overflow).
                                  const fontSize = 15.5;
                                  const lineBox = 25.0;
                                  final usable = math.max(
                                    0.0,
                                    bc.maxHeight - 6.0,
                                  );
                                  final lines = math.min(
                                    kCardMaxBodyLines,
                                    math.max(1, (usable / lineBox).floor()),
                                  );
                                  final fitted = fitCardEdition(headline, body);
                                  final cleaned = fitted.body
                                      .replaceAll(RegExp(r'…+$'), '')
                                      .replaceAll(RegExp(r'\.{3,}$'), '')
                                      .trim();
                                  final displayBody = softBreakLongTokens(
                                    cleaned,
                                  );
                                  return ClipRect(
                                    child: Align(
                                      alignment: Alignment.topLeft,
                                      child: Text(
                                        displayBody,
                                        maxLines: lines,
                                        // Ellipsis if layout still overflows — never mid-clip.
                                        overflow: TextOverflow.ellipsis,
                                        softWrap: true,
                                        textWidthBasis: TextWidthBasis.parent,
                                        style: TextStyle(
                                          fontSize: fontSize,
                                          height: lineBox / fontSize,
                                          color: th.body,
                                          leadingDistribution:
                                              TextLeadingDistribution.even,
                                        ),
                                      ),
                                    ),
                                  );
                                },
                              ),
                            ),
                          if (showDateRow) ...[
                            const SizedBox(height: 8),
                            Row(
                              crossAxisAlignment: CrossAxisAlignment.center,
                              children: [
                                if (hasLink)
                                  Expanded(
                                    child: InkWell(
                                      onTap: onReadFull,
                                      child: SizedBox(
                                        height: 28,
                                        child: Row(
                                          children: [
                                            Icon(
                                              Icons.open_in_new,
                                              size: 16,
                                              color: th.link,
                                            ),
                                            const SizedBox(width: 6),
                                            Flexible(
                                              child: Text(
                                                label,
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: TextStyle(
                                                  fontSize: 13.5,
                                                  fontWeight: FontWeight.w600,
                                                  color: th.link,
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  )
                                else
                                  const Spacer(),
                                if (dateLabel.isNotEmpty)
                                  Text(
                                    dateLabel,
                                    maxLines: 1,
                                    textAlign: TextAlign.right,
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w500,
                                      color: th.body,
                                      height: 1.2,
                                    ),
                                  ),
                              ],
                            ),
                            const SizedBox(height: 8),
                          ],
                        ],
                      ),
                    ),
                  ),
                  if (showFooter)
                    GestureDetector(
                      // Claim vertical drag in the footer so flip-stack gestures
                      // do not cancel like / dislike / other action taps.
                      behavior: HitTestBehavior.opaque,
                      onVerticalDragStart: (_) {},
                      onVerticalDragUpdate: (_) {},
                      onVerticalDragEnd: (_) {},
                      child: Container(
                        decoration: BoxDecoration(
                          border: Border(top: BorderSide(color: th.line)),
                        ),
                        padding: const EdgeInsets.fromLTRB(8, 8, 8, 8),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.end,
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            _Action(
                              icon: liked
                                  ? Icons.thumb_up
                                  : Icons.thumb_up_outlined,
                              color: liked ? InfactsColors.brand : th.body,
                              tooltip: 'Like',
                              onTap: onLike,
                            ),
                            _Action(
                              icon: disliked
                                  ? Icons.thumb_down
                                  : Icons.thumb_down_outlined,
                              color: disliked ? InfactsColors.brand : th.body,
                              tooltip: 'Dislike',
                              onTap: onDislike,
                            ),
                            _Action(
                              icon: Icons.chat_bubble_outline,
                              color: th.body,
                              tooltip: 'Comments',
                              onTap: onComment,
                            ),
                            _Action(
                              icon: saved
                                  ? Icons.bookmark
                                  : Icons.bookmark_border,
                              color: saved ? InfactsColors.brand : th.body,
                              tooltip: 'Save story',
                              onTap: onSave,
                            ),
                            _Action(
                              icon: Icons.share_outlined,
                              color: th.body,
                              tooltip: 'Share',
                              onTap: onShare,
                            ),
                            _Action(
                              icon: Icons.more_vert,
                              color: th.body,
                              tooltip: 'More options',
                              onTap: onMore,
                              width: 36,
                              size: 20,
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}

class _CardTheme {
  const _CardTheme({
    required this.bg,
    required this.ink,
    required this.sub,
    required this.body,
    required this.line,
    required this.ini,
    required this.iniFg,
    required this.link,
  });

  final Color bg;
  final Color ink;
  final Color sub;
  final Color body;
  final Color line;
  final Color ini;
  final Color iniFg;
  final Color link;

  static _CardTheme of(bool dark) => dark
      ? const _CardTheme(
          bg: InfactsColors.darkSurface,
          ink: InfactsColors.darkInk,
          sub: InfactsColors.darkSub,
          body: InfactsColors.darkBody,
          line: InfactsColors.darkCardLine,
          ini: InfactsColors.darkInk,
          iniFg: InfactsColors.inkAdmin,
          link: InfactsColors.darkLink,
        )
      : const _CardTheme(
          bg: Colors.white,
          ink: InfactsColors.inkAdmin,
          sub: InfactsColors.grey600,
          body: InfactsColors.slate,
          line: InfactsColors.line,
          ini: InfactsColors.inkAdmin,
          iniFg: Colors.white,
          link: InfactsColors.brandText,
        );
}

class _OverlayPill extends StatelessWidget {
  const _OverlayPill({
    required this.text,
    required this.bg,
    required this.fg,
    required this.size,
    required this.pad,
  });
  final String text;
  final Color bg;
  final Color fg;
  final double size;
  final EdgeInsets pad;

  @override
  Widget build(BuildContext context) => Container(
    padding: pad,
    decoration: BoxDecoration(
      color: bg,
      borderRadius: BorderRadius.circular(6),
    ),
    child: Text(
      text,
      style: TextStyle(
        color: fg,
        fontSize: size,
        fontWeight: FontWeight.w700,
        height: 1.2,
      ),
    ),
  );
}

/// Author + designation (left) and location (right) on the hero gradient strip.
class _HeroMetaStrip extends StatelessWidget {
  const _HeroMetaStrip({
    required this.name,
    required this.staff,
    required this.designation,
    required this.location,
    this.avatarUrl,
    this.onAuthorTap,
  });
  final String name;
  final String? avatarUrl;
  final bool staff;
  final String designation;
  final String location;
  final VoidCallback? onAuthorTap;

  @override
  Widget build(BuildContext context) {
    const ink = Colors.white;
    const muted = Color(0xCCFFFFFF);
    final trimmed = name.trim();
    final initial = trimmed.isNotEmpty
        ? trimmed.substring(0, 1).toUpperCase()
        : '?';
    return Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        Expanded(
          child: InkWell(
            onTap: onAuthorTap,
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                _AuthorAvatar(url: avatarUrl, initial: initial),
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
                            const StaffTick(),
                          ],
                        ],
                      ),
                      if (designation.isNotEmpty) ...[
                        const SizedBox(height: 2),
                        Text(
                          designation,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 11.5,
                            color: muted,
                            height: 1.2,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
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
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerRight,
                    child: Text(
                      location,
                      maxLines: 1,
                      softWrap: false,
                      textAlign: TextAlign.right,
                      style: const TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w600,
                        color: ink,
                        height: 1.2,
                      ),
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

class _AuthorAvatar extends StatelessWidget {
  const _AuthorAvatar({required this.initial, this.url});
  final String? url;
  final String initial;

  @override
  Widget build(BuildContext context) {
    final hasUrl = (url ?? '').trim().isNotEmpty;
    return Container(
      width: 24,
      height: 24,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        border: Border.all(
          color: Colors.white.withValues(alpha: 0.55),
          width: 1,
        ),
        color: const Color(0x66FFFFFF),
      ),
      clipBehavior: Clip.antiAlias,
      child: hasUrl
          ? Image.network(
              url!.trim(),
              fit: BoxFit.cover,
              errorBuilder: (_, _, _) => _Initial(initial),
            )
          : _Initial(initial),
    );
  }
}

class _Initial extends StatelessWidget {
  const _Initial(this.letter);
  final String letter;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Text(
        letter,
        style: const TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w700,
          color: Colors.white,
          height: 1,
        ),
      ),
    );
  }
}

class _Poll extends StatelessWidget {
  const _Poll({required this.options, this.votes});
  final List<PollOption> options;
  final String? votes;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (var i = 0; i < options.length; i++) ...[
            Container(
              height: 48,
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: i == 0
                      ? InfactsColors.scheduledFg
                      : InfactsColors.line,
                  width: 1.5,
                ),
              ),
              clipBehavior: Clip.antiAlias,
              child: Stack(
                children: [
                  Positioned.fill(
                    child: FractionallySizedBox(
                      alignment: Alignment.centerLeft,
                      widthFactor: (options[i].percent / 100).clamp(0.0, 1.0),
                      child: ColoredBox(
                        color: i == 0
                            ? InfactsColors.scheduledBg
                            : const Color(0xFFF3F4F6),
                      ),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 14),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Flexible(
                          child: Text(
                            options[i].label,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 14.5,
                              fontWeight: FontWeight.w600,
                              color: InfactsColors.inkAdmin,
                            ),
                          ),
                        ),
                        Text(
                          '${options[i].percent}%',
                          style: const TextStyle(
                            fontSize: 14.5,
                            fontWeight: FontWeight.w700,
                            color: InfactsColors.inkAdmin,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 8),
          ],
          if (votes != null)
            Text(
              '$votes votes · you voted · results update live',
              style: const TextStyle(
                fontSize: 12.5,
                color: InfactsColors.grey600,
              ),
            ),
        ],
      ),
    );
  }
}

class _Action extends StatelessWidget {
  const _Action({
    required this.icon,
    required this.color,
    required this.tooltip,
    this.onTap,
    this.width = 44,
    this.size = 22,
  });
  final IconData icon;
  final Color color;
  final String tooltip;
  final VoidCallback? onTap;
  final double width;
  final double size;

  @override
  Widget build(BuildContext context) => IconButton(
    onPressed: onTap,
    tooltip: tooltip,
    icon: Icon(icon, size: size, color: color),
    constraints: BoxConstraints(minWidth: width, minHeight: 44),
    padding: EdgeInsets.zero,
  );
}

class _Hero extends StatelessWidget {
  const _Hero({this.url, required this.tint, required this.dark});
  final String? url;
  final Color tint;
  final bool dark;

  @override
  Widget build(BuildContext context) {
    final dpr = MediaQuery.devicePixelRatioOf(context);
    final cacheW = (390 * dpr).round().clamp(390, 1200);
    final cacheH = (InfactsSize.heroHeight * dpr).round().clamp(250, 1000);
    return DelayedNetworkHero(
      url: url,
      tint: tint,
      dark: dark,
      cacheWidth: cacheW,
      cacheHeight: cacheH,
      fadeIn: true,
    );
  }
}

/// Network image: tint while loading; brand/fallback only when unavailable.
///
/// - Missing URL / decode error → fallback immediately
/// - Loading (any speed) → tint only — never swap in brand (avoids card flash)
/// - Image ready → photo on top of tint (optional soft fade)
class DelayedNetworkHero extends StatefulWidget {
  const DelayedNetworkHero({
    super.key,
    this.url,
    required this.tint,
    this.dark = false,
    this.markSize = 56,
    this.cacheWidth,
    this.cacheHeight,
    this.fadeIn = false,

    /// Kept for call-site compat; slow-path brand was removed (caused flashing).
    this.fallbackDelay = const Duration(milliseconds: 600),
    this.fallback,
  });

  final String? url;
  final Color tint;
  final bool dark;
  final double markSize;
  final int? cacheWidth;
  final int? cacheHeight;
  final bool fadeIn;
  final Duration fallbackDelay;

  /// Optional custom unavailable widget (default: Infacts brand cover).
  final Widget? fallback;

  @override
  State<DelayedNetworkHero> createState() => _DelayedNetworkHeroState();
}

class _DelayedNetworkHeroState extends State<DelayedNetworkHero> {
  bool _ready = false;
  bool _failed = false;
  String? _loadedUrl;

  @override
  void didUpdateWidget(covariant DelayedNetworkHero oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.url != widget.url) {
      _ready = false;
      _failed = false;
      _loadedUrl = null;
    }
  }

  Color get _tintBg {
    final base = widget.tint;
    return widget.dark
        ? Color.lerp(InfactsColors.brandDeep, Colors.black, 0.35)!
        : Color.lerp(base, InfactsColors.brandTint, 0.55)!;
  }

  Widget get _placeholder =>
      widget.fallback ??
      BrandHeroPlaceholder(
        tint: widget.tint,
        dark: widget.dark,
        markSize: widget.markSize,
      );

  void _markReady() {
    final url = widget.url;
    if (_ready && _loadedUrl == url) return;
    _ready = true;
    _loadedUrl = url;
    // Defer setState — frameBuilder must stay side-effect free across builds.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (_ready && _loadedUrl == widget.url) setState(() {});
    });
  }

  void _markFailed() {
    if (_failed) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || _failed) return;
      setState(() => _failed = true);
    });
  }

  @override
  Widget build(BuildContext context) {
    final url = (widget.url ?? '').trim();
    if (url.isEmpty || _failed) return _placeholder;

    // Stable stack: tint underneath, photo fades/opacifies on top — no widget swap.
    return Stack(
      fit: StackFit.expand,
      children: [
        ColoredBox(color: _tintBg),
        Image.network(
          url,
          fit: BoxFit.cover,
          alignment: Alignment.topCenter,
          width: double.infinity,
          height: double.infinity,
          cacheWidth: widget.cacheWidth,
          cacheHeight: widget.cacheHeight,
          filterQuality: FilterQuality.medium,
          gaplessPlayback: true,
          errorBuilder: (_, _, _) {
            _markFailed();
            return const SizedBox.shrink();
          },
          frameBuilder: (context, child, frame, wasSynchronouslyLoaded) {
            final hasFrame = wasSynchronouslyLoaded || frame != null;
            if (hasFrame) _markReady();
            final show = hasFrame || _ready;
            if (!widget.fadeIn) {
              return Opacity(opacity: show ? 1 : 0, child: child);
            }
            return AnimatedOpacity(
              opacity: show ? 1 : 0,
              duration: const Duration(milliseconds: 180),
              curve: Curves.easeOut,
              child: child,
            );
          },
        ),
      ],
    );
  }
}

/// Rectangular Infacts brand cover (1200×675) while hero loads / missing.
/// Exact asset: `assets/infacts-brand-cover.webp` (same as web public/brand).
class BrandHeroPlaceholder extends StatelessWidget {
  const BrandHeroPlaceholder({
    super.key,
    this.tint,
    this.dark = false,
    this.markSize = 56,
  });
  final Color? tint;
  final bool dark;

  /// Kept for call-site compat; cover image is full-bleed (markSize unused).
  final double markSize;

  static const _coverAsset = 'assets/infacts-brand-cover.webp';

  @override
  Widget build(BuildContext context) {
    final base = tint ?? InfactsColors.brandTint;
    final bg = dark
        ? Color.lerp(InfactsColors.brandDeep, Colors.black, 0.35)!
        : Color.lerp(base, InfactsColors.brandTint, 0.55)!;
    return ColoredBox(
      color: bg,
      child: Image.asset(
        _coverAsset,
        package: 'flutter_core',
        fit: BoxFit.cover,
        alignment: Alignment.topCenter,
        width: double.infinity,
        height: double.infinity,
        errorBuilder: (_, _, _) => Center(
          child: Opacity(opacity: 0.92, child: InfactsMark(size: markSize)),
        ),
      ),
    );
  }
}

/// Illustrated placeholder photo from Card.dc.html (390 x 300 viewBox).
class HeroArtPainter extends CustomPainter {
  const HeroArtPainter();

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 390, size.height / 300);

    final sky = Paint()
      ..shader = const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [Color(0x73FFFFFF), Color(0x00FFFFFF)],
      ).createShader(const Rect.fromLTWH(0, 0, 390, 300));
    canvas.drawRect(const Rect.fromLTWH(0, 0, 390, 300), sky);

    canvas.drawCircle(
      const Offset(300, 86),
      34,
      Paint()..color = const Color(0x8CFFFFFF),
    );

    final far = Path()
      ..moveTo(0, 210)
      ..cubicTo(70, 160, 120, 175, 180, 196)
      ..cubicTo(240, 217, 300, 150, 390, 178)
      ..lineTo(390, 300)
      ..lineTo(0, 300)
      ..close();
    canvas.drawPath(far, Paint()..color = const Color(0x1214161C));

    final near = Path()
      ..moveTo(0, 244)
      ..cubicTo(80, 214, 150, 226, 220, 240)
      ..cubicTo(290, 254, 330, 224, 390, 232)
      ..lineTo(390, 300)
      ..lineTo(0, 300)
      ..close();
    canvas.drawPath(near, Paint()..color = const Color(0x1F14161C));

    final towers = Path()
      ..moveTo(58, 300)
      ..lineTo(58, 226)
      ..lineTo(80, 226)
      ..lineTo(80, 208)
      ..lineTo(106, 208)
      ..lineTo(106, 226)
      ..lineTo(124, 226)
      ..lineTo(124, 300)
      ..close()
      ..moveTo(250, 300)
      ..lineTo(250, 240)
      ..lineTo(280, 240)
      ..lineTo(280, 226)
      ..lineTo(300, 226)
      ..lineTo(300, 300)
      ..close();
    canvas.drawPath(towers, Paint()..color = const Color(0x1A14161C));
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
