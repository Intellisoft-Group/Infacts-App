import 'package:flutter/material.dart';

import '../tokens.dart';
import 'basics.dart';
import 'brand.dart';
import 'copyright.dart';

/// Full-screen branded connection / server unreachable page.
///
/// Splash screens must stay logo-only; route here on failure instead.
class NoInternetPage extends StatelessWidget {
  const NoInternetPage({
    super.key,
    this.title = 'No internet connection',
    this.body =
        'Check your Wi‑Fi or mobile data, then try again. Infacts needs a connection to load news.',
    this.onRetry,
    this.secondaryLabel,
    this.onSecondary,
    this.showCopyright = true,
  });

  final String title;
  final String body;
  final VoidCallback? onRetry;
  final String? secondaryLabel;
  final VoidCallback? onSecondary;
  final bool showCopyright;

  @override
  Widget build(BuildContext context) {
    final displayStyle = Theme.of(context).textTheme.displayLarge;
    return Scaffold(
      backgroundColor: InfactsColors.canvas,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(28, 24, 28, 20),
          child: Column(
            children: [
              const Spacer(flex: 2),
              const InfactsLogo(size: 48, onDark: false),
              const SizedBox(height: 36),
              Text(
                title,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontFamily: displayStyle?.fontFamily,
                            fontFamilyFallback: displayStyle?.fontFamilyFallback ?? InfactsFonts.indic,
                  fontSize: 24,
                  fontWeight: FontWeight.w700,
                  letterSpacing: -0.4,
                  color: InfactsColors.inkAdmin,
                  height: 1.25,
                ),
              ),
              const SizedBox(height: 12),
              Text(
                body,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 15,
                  height: 1.5,
                  color: InfactsColors.grey600,
                ),
              ),
              const SizedBox(height: 28),
              InfactsButton.primary(
                label: 'Try again',
                height: 52,
                onPressed: onRetry,
              ),
              if (secondaryLabel != null && onSecondary != null) ...[
                const SizedBox(height: 14),
                TextButton(
                  onPressed: onSecondary,
                  child: Text(
                    secondaryLabel!,
                    style: const TextStyle(
                      fontSize: 14.5,
                      fontWeight: FontWeight.w600,
                      color: InfactsColors.brandDeep,
                    ),
                  ),
                ),
              ],
              const Spacer(flex: 3),
              if (showCopyright) const InfactsCopyright(fontSize: 12),
            ],
          ),
        ),
      ),
    );
  }
}
