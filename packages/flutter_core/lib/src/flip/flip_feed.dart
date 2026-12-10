import 'package:flutter/material.dart';

import '../models/models.dart';
import '../tokens.dart';
import '../widgets/ad_card.dart';
import '../widgets/feed_card.dart';
import 'flip_card_stack.dart';

typedef StoryCardBuilder = Widget Function(
  BuildContext context,
  Story story,
  int index,
);
typedef AdCardBuilder = Widget Function(
  BuildContext context,
  FeedItem ad,
  int index,
);

/// Feed of story cards (and interleaved ads) rendered through a [FlipCardStack].
///
/// With [stackPeek] the two "back of the pile" cards from Main.dc.html
/// (`#3A3D47` then `#2A2C34`) peek out under the current card.
class FlipFeed extends StatelessWidget {
  const FlipFeed({
    super.key,
    required this.items,
    required this.storyBuilder,
    this.adBuilder,
    this.controller,
    this.initialIndex = 0,
    this.onIndexChanged,
    this.onCommit,
    this.onEndReached,
    this.endThreshold = 2,
    this.padding = EdgeInsets.zero,
    this.stackPeek = false,
    this.peekColors = const [InfactsColors.stackMid, InfactsColors.stackBack],
    this.enableHaptics = true,
  });

  /// Items already containing ads (see [FeedItem.withAds]).
  final List<FeedItem> items;
  final StoryCardBuilder storyBuilder;
  final AdCardBuilder? adBuilder;
  final FlipCardController? controller;
  final int initialIndex;
  final void Function(int index, FeedItem item)? onIndexChanged;
  /// Settling toward [index] (parallel with flip animation). See [FlipCardStack.onCommit].
  final void Function(int index, FeedItem item)? onCommit;

  /// Fired when the user gets within [endThreshold] cards of the end.
  final VoidCallback? onEndReached;
  final int endThreshold;
  final EdgeInsets padding;

  /// Draw the stacked cards peeking under the current one.
  final bool stackPeek;
  final List<Color> peekColors;

  /// Soft swipe commit/land ticks (tests can set false).
  final bool enableHaptics;

  /// Convenience: interleave [ads] using the token rule (1 per 4 cards).
  static List<FeedItem> withAds(
    List<Story> stories,
    List<FeedItem> ads, {
    int every = InfactsAds.oneAdEveryNCards,
  }) => FeedItem.withAds(
    stories,
    ads,
    every: every.clamp(InfactsAds.adminMin, InfactsAds.adminMax),
  );

  @override
  Widget build(BuildContext context) {
    final stack = FlipCardStack(
      controller: controller,
      itemCount: items.length,
      initialIndex: initialIndex,
      enableHaptics: enableHaptics,
      onCommit: onCommit == null
          ? null
          : (i) {
              if (i >= 0 && i < items.length) onCommit!(i, items[i]);
            },
      onIndexChanged: (i) {
        onIndexChanged?.call(i, items[i]);
        if (i >= items.length - endThreshold) onEndReached?.call();
      },
      itemBuilder: (context, i) {
        final item = items[i];
        if (item.isAd) {
          return adBuilder?.call(context, item, i) ?? AdCard(item: item);
        }
        final story = item.story;
        if (story == null) return const SizedBox.shrink();
        return storyBuilder(context, story, i);
      },
    );
    if (!stackPeek) return Padding(padding: padding, child: stack);

    BoxDecoration layer(Color c) => BoxDecoration(
      color: c,
      borderRadius: BorderRadius.circular(InfactsRadius.feedCard),
    );
    return ClipRect(
      child: Padding(
      padding: padding,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          // Layers peek 10 px (mid) and 20 px (back) under the card, inset
          // 10 / 22 px horizontally - Main.dc.html.
          Positioned(
            left: 22,
            right: 22,
            top: 20,
            bottom: -20,
            child: DecoratedBox(decoration: layer(peekColors.last)),
          ),
          Positioned(
            left: 10,
            right: 10,
            top: 10,
            bottom: -10,
            child: DecoratedBox(decoration: layer(peekColors.first)),
          ),
          Positioned.fill(
            child: DecoratedBox(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(InfactsRadius.feedCard),
                boxShadow: const [
                  BoxShadow(
                    color: Color(0x80000000),
                    blurRadius: 48,
                    offset: Offset(0, 24),
                  ),
                  BoxShadow(
                    color: Color(0x4D000000),
                    blurRadius: 12,
                    offset: Offset(0, 4),
                  ),
                ],
              ),
              child: stack,
            ),
          ),
        ],
      ),
    ));
  }
}

/// Alias matching the design vocabulary.
typedef FlipFeedCard = FeedCard;
