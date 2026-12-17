export class PromptData {
  static wrap(tag, text) {
    const safeText = String(text ?? '').replaceAll(`</${tag}>`, '');
    return `<${tag}>\n${safeText}\n</${tag}>`;
  }
}