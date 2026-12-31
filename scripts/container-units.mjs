import stylelint from 'stylelint';

const { createPlugin, utils } = stylelint;
const name = 'wj-pdf/container-no-px';

const messages = utils.ruleMessages(name, {
  rejected: () => 'Expected a container query in rem, which grows with the letters of the reader',
});

/** `unit-disallowed-list` looks in the media queries, and not in the container queries. */
const rule = (isOn) => (root, result) => {
  if (!utils.validateOptions(result, name, { actual: isOn, possible: [true] })) {
    return;
  }
  root.walkAtRules(/^container$/i, (node) => {
    if (/\dpx\b/i.test(node.params)) {
      utils.report({
        result,
        ruleName: name,
        message: messages.rejected(),
        node,
        word: node.params,
      });
    }
  });
};
rule.ruleName = name;
rule.messages = messages;
rule.meta = { url: 'https://github.com/wojciechjablonski96/wj-pdf/issues/94' };

export default createPlugin(name, rule);
