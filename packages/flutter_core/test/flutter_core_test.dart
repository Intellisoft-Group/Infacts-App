import 'package:flutter/material.dart';
import 'package:flutter_core/flutter_core.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('FlipPhysics', () {
    test('338px of drag is 180 degrees', () {
      expect(FlipPhysics.angleForDrag(338), closeTo(180, 1e-9));
      expect(FlipPhysics.angleForDrag(169), closeTo(90, 1e-9));
      expect(FlipPhysics.angleForDrag(1000), 180);
    });

    test('completes past 90deg or on a fast flick', () {
      expect(FlipPhysics.shouldComplete(91, 0), isTrue);
      expect(FlipPhysics.shouldComplete(89, 0), isFalse);
      expect(FlipPhysics.shouldComplete(10, 0.36), isTrue);
      expect(FlipPhysics.shouldComplete(10, 0.34), isFalse);
    });

    test('tokens', () {
      expect(InfactsFlip.duration.inMilliseconds, 620);
      expect(InfactsFlip.perspectivePx, 1400);
      expect(InfactsAds.oneAdEveryNCards, 4);
      expect(InfactsPay.earningsForViews(1000), 10);
    });
  });

  group('models', () {
    test('Story parses editions and falls back to English', () {
      final s = Story.fromJson({
        'id': 's1',
        'status': 'IN_REVIEW',
        'editions': [
          {'language': 'en', 'headline': 'Hello', 'body': 'World'},
        ],
      });
      expect(s.status, StoryStatus.inReview);
      expect(s.headline('te'), 'Hello');
    });

    test('ads are inserted after every 4 cards', () {
      final stories = List.generate(9, (i) => Story(id: '$i'));
      final items = FeedItem.withAds(stories, [
        const FeedItem.ad(id: 'a', adTitle: 'Ad'),
      ]);
      expect(items.length, 11);
      expect(items[4].isAd, isTrue);
      expect(items[9].isAd, isTrue);
    });

    test('FeedItem parses nested API ad payload', () {
      final item = FeedItem.fromJson({
        'type': 'ad',
        'ad': {
          'id': 'camp1',
          'headline': 'Festive sale',
          'body': 'Up to 40% off',
          'imageUrl': 'https://cdn.example/a.jpg',
          'ctaLabel': 'Shop',
          'ctaUrl': 'https://example.com',
          'format': 'SPONSORED_CARD',
          'sponsor': 'Silk House',
        },
      });
      expect(item.isAd, isTrue);
      expect(item.id, 'camp1');
      expect(item.adTitle, 'Festive sale');
      expect(item.adBody, 'Up to 40% off');
      expect(item.adFormat, AdFormat.sponsored);
      expect(item.sponsor, 'Silk House');
      expect(item.adCtaUrl, 'https://example.com');
    });
  });

  group('ApiClient', () {
    test('builds /api/v1 urls', () {
      final c = ApiClient(baseUrl: 'http://localhost:3000/');
      expect(
        c.uri('/feed', {'page': 1}).toString(),
        'http://localhost:3000/api/v1/feed?page=1',
      );
    });
  });

  testWidgets('FlipCardStack flips on swipe up', (tester) async {
    var index = 0;
    await tester.pumpWidget(
      MaterialApp(
        theme: InfactsTheme.light(useGoogleFonts: false),
        home: Scaffold(
          body: FlipCardStack(
            itemCount: 3,
            enableHaptics: false,
            onIndexChanged: (i) => index = i,
            itemBuilder: (_, i) => Center(child: Text('Card $i')),
          ),
        ),
      ),
    );
    expect(find.text('Card 0'), findsOneWidget);
    // 200px drag > 90deg (169px)
    await tester.drag(find.byType(FlipCardStack), const Offset(0, -200));
    await tester.pumpAndSettle();
    expect(index, 1);
    expect(find.text('Card 1'), findsOneWidget);
  });

  testWidgets('FlipCardStack snaps back on a short slow drag', (tester) async {
    var index = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: FlipCardStack(
            itemCount: 3,
            enableHaptics: false,
            onIndexChanged: (i) => index = i,
            itemBuilder: (_, i) => Center(child: Text('Card $i')),
          ),
        ),
      ),
    );
    final g = await tester.startGesture(
      tester.getCenter(find.byType(FlipCardStack)),
    );
    await g.moveBy(const Offset(0, -60));
    await tester.pump(const Duration(seconds: 1));
    await g.up();
    await tester.pumpAndSettle();
    expect(index, 0);
  });

  testWidgets('FeedCard shows staff tick only for staff authors', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SizedBox(
            width: 366,
            height: 676,
            child: Column(
              children: const [
                Expanded(
                  child: FeedCard(headline: 'H', body: 'B', isStaff: true),
                ),
                Expanded(
                  child: FeedCard(
                    headline: 'H',
                    body: 'B',
                    isStaff: false,
                    authorDesignation: 'Local reporter',
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    expect(find.byType(StaffTick), findsOneWidget);
    expect(find.byType(ContributorLabel), findsNothing);
    expect(find.text('Local reporter'), findsOneWidget);
  });
}
