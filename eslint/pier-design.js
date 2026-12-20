/**
 * Pier design rules that agents and people tend to drift from. Each message says why,
 * so the fix is obvious from the lint output. See docs/PIER_DESIGN_SYSTEM.md.
 *
 * Checks every string in .tsx files (className strings, cn() arguments, template parts).
 */

const CHECKS = [
  {
    id: 'no-raw-hex',
    re: /(?:^|[\s:'"`])(?:[a-z]+-)+\[#[0-9a-fA-F]{3,8}\]/,
    message:
      'Raw hex color in a class. Use a Pier token from tailwind.config.js (ink, parchment, paper, slate, gilt, …) so colors stay consistent and themeable.',
  },
  {
    id: 'no-transition-all',
    re: /(?:^|[\s:'"`])transition-all(?=$|[\s'"`])/,
    message:
      'transition-all animates properties you did not mean to (layout, size). Name them: transition-colors, transition-[opacity,transform], or the .pressable utility.',
  },
  {
    id: 'no-h-screen',
    re: /(?:^|[\s:'"`])(?:min-|max-)?h-screen(?=$|[\s'"`])/,
    message:
      'h-screen is 100vh, which runs behind the mobile URL bar. Use h-dvh / min-h-dvh for app shells and min-h-svh for heroes.',
  },
];

function checkText(context, node, text) {
  for (const check of CHECKS) {
    if (check.re.test(text)) {
      context.report({ node, messageId: check.id });
    }
  }
}

const classStrings = {
  meta: {
    type: 'suggestion',
    docs: { description: 'Pier design rules for class strings' },
    messages: Object.fromEntries(CHECKS.map((c) => [c.id, c.message])),
    schema: [],
  },
  create(context) {
    return {
      Literal(node) {
        if (typeof node.value === 'string') checkText(context, node, node.value);
      },
      TemplateElement(node) {
        checkText(context, node, node.value.raw);
      },
    };
  },
};

export default {
  rules: { 'class-strings': classStrings },
};
