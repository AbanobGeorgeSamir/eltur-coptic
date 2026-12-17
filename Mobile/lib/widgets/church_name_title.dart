import 'package:material_ui/material_ui.dart';

class ChurchNameTitle extends StatelessWidget {
  const ChurchNameTitle({super.key});

  static const value = 'كنيسة موسى النبي ومارمرقس الرسول - طور سيناء';

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: value,
      excludeSemantics: true,
      child: const Text(
        value,
        maxLines: 2,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(fontSize: 12, height: 1.2),
      ),
    );
  }
}
