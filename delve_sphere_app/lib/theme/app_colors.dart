import 'package:flutter/material.dart';

/// Official DELVE brand palette — see DELVE_Executive_Brand_Book, "10 · Visual Identity".
/// Teal is the signal color: reserved for live states, actions and alerts.
/// Abyss anchors the dark-first identity; never used for primary body copy.
class AppColors {
  AppColors._();

  static const Color delveTeal = Color(0xFF00989B); // primary — signal
  static const Color abyss = Color(0xFF00181A); // primary — depth
  static const Color deepCurrent = Color(0xFF00585A); // secondary — structure
  static const Color mistGrey = Color(0xFFDCDEDD); // secondary — light surface
  static const Color signalGrey = Color(0xFF99A2A1); // accent — quiet info

  // Derived surfaces for the dark-first console, built from the five brand tones.
  static const Color surface = Color(0xFF041F21); // card surface on Abyss
  static const Color surfaceRaised = Color(0xFF0A2B2D); // elevated card
  static const Color surfaceBorder = Color(0x1A00989B); // 10% teal hairline

  // Status colors — kept inside the brand family so alerts never feel foreign.
  static const Color statusOk = delveTeal;
  static const Color statusWarn = Color(0xFFD9A441);
  static const Color statusCritical = Color(0xFFC85C5C);
  static const Color statusOffline = signalGrey;

  static const Color textPrimary = Color(0xFFF3F6F5);
  static const Color textSecondary = Color(0xFFAFC0BF);
  static const Color textOnLight = Color(0xFF0B2224);
}
