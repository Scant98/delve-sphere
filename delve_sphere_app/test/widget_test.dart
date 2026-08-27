// Basic smoke test for DELVE Sphere: the app boots to the splash screen
// and shows the brand mark before the timed redirect to login fires.

import 'package:flutter_test/flutter_test.dart';

import 'package:delve_sphere_app/main.dart';

void main() {
  testWidgets('App boots to the splash screen', (WidgetTester tester) async {
    await tester.pumpWidget(const DelveSphereApp());

    expect(find.text('DELVE'), findsOneWidget);
    expect(find.text('SPHERE'), findsOneWidget);

    // Splash auto-navigates to Login after a delay — settle that timer so
    // the test doesn't leak a pending Future.
    await tester.pumpAndSettle(const Duration(milliseconds: 1900));
  });
}
