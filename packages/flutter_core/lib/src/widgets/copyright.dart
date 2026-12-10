import 'package:flutter/material.dart';

import '../tokens.dart';

/// Canonical product copyright: © {year} **Repute Media Group**. All rights reserved.
class InfactsCopyright extends StatelessWidget {
  const InfactsCopyright({
    super.key,
    this.color = InfactsColors.grey600,
    this.fontSize = 12.5,
    this.textAlign = TextAlign.center,
  });

  final Color color;
  final double fontSize;
  final TextAlign textAlign;

  static int get year => DateTime.now().year;

  static String get plain =>
      '© $year Repute Media Group. All rights reserved.';

  @override
  Widget build(BuildContext context) {
    final base = TextStyle(fontSize: fontSize, color: color, height: 1.35);
    return Text.rich(
      TextSpan(
        style: base,
        children: [
          TextSpan(text: '© $year '),
          TextSpan(
            text: 'Repute Media Group',
            style: base.copyWith(fontWeight: FontWeight.w700),
          ),
          const TextSpan(text: '. All rights reserved.'),
        ],
      ),
      textAlign: textAlign,
    );
  }
}
