import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import 'tokens.dart';

/// Light / dark [ThemeData] built from the Infacts design tokens.
abstract final class InfactsTheme {
  /// Text style helpers (type scale from tokens).
  static TextStyle largeTitle(BuildContext c) =>
      _display(c, 28, 34, FontWeight.w700);
  static TextStyle cardHeadline(BuildContext c) =>
      _display(c, 22, 28, FontWeight.w700);
  static TextStyle screenTitle(BuildContext c) =>
      _inter(c, 17, 22, FontWeight.w600);
  static TextStyle body(BuildContext c) => _inter(c, 15, 24, FontWeight.w400);
  static TextStyle cardBody(BuildContext c) =>
      _inter(c, 15.5, 25, FontWeight.w400);
  static TextStyle label(BuildContext c) => _inter(c, 13, 18, FontWeight.w600);
  static TextStyle caption(BuildContext c) =>
      _inter(c, 12.5, 17, FontWeight.w400);

  static TextStyle _display(
    BuildContext c,
    double size,
    double lh,
    FontWeight w,
  ) => _base(c, InfactsFonts.display, size, lh, w);
  static TextStyle _inter(
    BuildContext c,
    double size,
    double lh,
    FontWeight w,
  ) => _base(c, InfactsFonts.body, size, lh, w);

  static TextStyle _base(
    BuildContext c,
    String family,
    double size,
    double lh,
    FontWeight w,
  ) {
    final base = Theme.of(c).textTheme.bodyMedium ?? const TextStyle();
    return base.copyWith(
      fontFamily: family == InfactsFonts.display
          ? Theme.of(c).textTheme.displayLarge?.fontFamily
          : Theme.of(c).textTheme.bodyMedium?.fontFamily,
      fontSize: size,
      height: lh / size,
      fontWeight: w,
    );
  }

  static ThemeData light({bool useGoogleFonts = true}) =>
      _build(Brightness.light, useGoogleFonts);

  static ThemeData dark({bool useGoogleFonts = true}) =>
      _build(Brightness.dark, useGoogleFonts);

  static ThemeData _build(Brightness brightness, bool useGoogleFonts) {
    final isDark = brightness == Brightness.dark;
    final canvas = isDark ? InfactsColors.darkCanvas : InfactsColors.canvas;
    final surface = isDark ? InfactsColors.darkSurface : InfactsColors.surface;
    final onSurface = isDark ? Colors.white : InfactsColors.ink;
    final line = isDark ? InfactsColors.darkLine : InfactsColors.line;

    final scheme = ColorScheme(
      brightness: brightness,
      primary: InfactsColors.brand,
      onPrimary: Colors.white,
      secondary: InfactsColors.ink,
      onSecondary: Colors.white,
      error: InfactsColors.error,
      onError: Colors.white,
      surface: surface,
      onSurface: onSurface,
      outline: line,
      outlineVariant: line,
      surfaceContainerHighest: isDark
          ? const Color(0xFF22262F)
          : InfactsColors.canvas,
      tertiary: InfactsColors.verifiedBlue,
    );

    final baseText = ThemeData(brightness: brightness).textTheme;
    TextTheme textTheme;
    if (useGoogleFonts) {
      // Resolve via GoogleFonts so files download; names align with InfactsFonts.indic.
      final fallback = <String>[
        GoogleFonts.notoSansTelugu().fontFamily!,
        GoogleFonts.notoSansDevanagari().fontFamily!,
        GoogleFonts.notoSansTamil().fontFamily!,
        GoogleFonts.notoSansKannada().fontFamily!,
        GoogleFonts.notoSansMalayalam().fontFamily!,
        GoogleFonts.notoSansBengali().fontFamily!,
        GoogleFonts.notoSansGujarati().fontFamily!,
        GoogleFonts.notoSansGurmukhi().fontFamily!,
        GoogleFonts.notoSansOriya().fontFamily!,
        GoogleFonts.notoNastaliqUrdu().fontFamily!,
        GoogleFonts.notoSansArabic().fontFamily!,
        GoogleFonts.notoSansMeeteiMayek().fontFamily!,
        GoogleFonts.notoSansOlChiki().fontFamily!,
      ];
      TextStyle? inter(TextStyle? s) =>
          s == null ? null : GoogleFonts.inter(textStyle: s);
      TextStyle? grotesk(TextStyle? s) => s == null
          ? null
          : GoogleFonts.spaceGrotesk(textStyle: s, fontWeight: FontWeight.w700);
      textTheme = baseText.copyWith(
        displayLarge: grotesk(baseText.displayLarge),
        displayMedium: grotesk(baseText.displayMedium),
        displaySmall: grotesk(baseText.displaySmall),
        headlineLarge: grotesk(baseText.headlineLarge),
        headlineMedium: grotesk(baseText.headlineMedium),
        headlineSmall: grotesk(baseText.headlineSmall),
        titleLarge: inter(baseText.titleLarge),
        titleMedium: inter(baseText.titleMedium),
        titleSmall: inter(baseText.titleSmall),
        bodyLarge: inter(baseText.bodyLarge),
        bodyMedium: inter(baseText.bodyMedium),
        bodySmall: inter(baseText.bodySmall),
        labelLarge: inter(baseText.labelLarge),
        labelMedium: inter(baseText.labelMedium),
        labelSmall: inter(baseText.labelSmall),
      );
      textTheme = _withFallback(textTheme, fallback);
    } else {
      textTheme = baseText;
    }
    textTheme = textTheme.apply(bodyColor: onSurface, displayColor: onSurface);

    // Type scale mapping.
    textTheme = textTheme.copyWith(
      headlineLarge: textTheme.headlineLarge?.copyWith(
        fontSize: 28,
        height: 34 / 28,
        fontWeight: FontWeight.w700,
      ),
      headlineSmall: textTheme.headlineSmall?.copyWith(
        fontSize: 22,
        height: 28 / 22,
        fontWeight: FontWeight.w700,
      ),
      titleMedium: textTheme.titleMedium?.copyWith(
        fontSize: 17,
        height: 22 / 17,
        fontWeight: FontWeight.w600,
      ),
      bodyLarge: textTheme.bodyLarge?.copyWith(fontSize: 15, height: 24 / 15),
      bodyMedium: textTheme.bodyMedium?.copyWith(fontSize: 15, height: 24 / 15),
      labelLarge: textTheme.labelLarge?.copyWith(
        fontSize: 13,
        height: 18 / 13,
        fontWeight: FontWeight.w600,
      ),
      bodySmall: textTheme.bodySmall?.copyWith(
        fontSize: 12.5,
        height: 17 / 12.5,
      ),
    );

    OutlineInputBorder border(Color c, [double w = 1]) => OutlineInputBorder(
      borderRadius: BorderRadius.circular(InfactsRadius.input),
      borderSide: BorderSide(color: c, width: w),
    );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: scheme,
      scaffoldBackgroundColor: canvas,
      canvasColor: canvas,
      textTheme: textTheme,
      dividerColor: line,
      dividerTheme: DividerThemeData(color: line, space: 1, thickness: 1),
      appBarTheme: AppBarTheme(
        backgroundColor: canvas,
        foregroundColor: onSurface,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        toolbarHeight: InfactsSize.appBar,
        titleTextStyle: textTheme.titleMedium,
      ),
      cardTheme: CardThemeData(
        color: surface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(InfactsRadius.card),
          side: BorderSide(color: line),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: surface,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 14,
          vertical: 14,
        ),
        border: border(line),
        enabledBorder: border(line),
        focusedBorder: border(InfactsColors.brand, 1.5),
        errorBorder: border(InfactsColors.error),
        hintStyle: const TextStyle(color: InfactsColors.grey400),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: surface,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(
            top: Radius.circular(InfactsRadius.sheet),
          ),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: InfactsColors.ink,
        contentTextStyle: const TextStyle(color: Colors.white),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(InfactsRadius.input),
        ),
      ),
      switchTheme: SwitchThemeData(
        thumbColor: WidgetStateProperty.all(Colors.white),
        trackColor: WidgetStateProperty.resolveWith(
          (s) => s.contains(WidgetState.selected)
              ? InfactsColors.brand
              : InfactsColors.grey400,
        ),
        trackOutlineColor: WidgetStateProperty.all(Colors.transparent),
      ),
      listTileTheme: const ListTileThemeData(
        minTileHeight: InfactsSize.listRow,
      ),
      splashFactory: InkRipple.splashFactory,
    );
  }

  static TextTheme _withFallback(TextTheme t, List<String> fb) {
    TextStyle? f(TextStyle? s) => s?.copyWith(fontFamilyFallback: fb);
    return t.copyWith(
      displayLarge: f(t.displayLarge),
      displayMedium: f(t.displayMedium),
      displaySmall: f(t.displaySmall),
      headlineLarge: f(t.headlineLarge),
      headlineMedium: f(t.headlineMedium),
      headlineSmall: f(t.headlineSmall),
      titleLarge: f(t.titleLarge),
      titleMedium: f(t.titleMedium),
      titleSmall: f(t.titleSmall),
      bodyLarge: f(t.bodyLarge),
      bodyMedium: f(t.bodyMedium),
      bodySmall: f(t.bodySmall),
      labelLarge: f(t.labelLarge),
      labelMedium: f(t.labelMedium),
      labelSmall: f(t.labelSmall),
    );
  }
}
