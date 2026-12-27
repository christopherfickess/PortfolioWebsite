// The small base layer that the account pages are built on. The travel and photography
// sites have the same one, which is why the account code looks alike on all three.
const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

// Marks a string as already-safe markup so html`` won't escape it.
class SafeHtml {
  constructor(value) {
    this.value = value;
  }
  toString() {
    return this.value;
  }
}

function toMarkup(value) {
  if (value == null || value === false) return "";
  if (value instanceof SafeHtml) return value.value;
  if (Array.isArray(value)) return value.map(toMarkup).join("");
  return String(value).replace(/[&<>"']/g, (character) => ESCAPES[character]);
}

// Tagged template: interpolated values are escaped, arrays are joined,
// null/undefined/false render nothing, and nested html`` stays as markup.
export function html(strings, ...values) {
  return new SafeHtml(strings.reduce((markup, text, index) => markup + text + toMarkup(values[index]), ""));
}

// A custom element that fills itself with render() and then runs afterRender().
export class Component extends HTMLElement {
  static tag = "";

  static define() {
    if (!customElements.get(this.tag)) customElements.define(this.tag, this);
  }

  connectedCallback() {
    if (this.rendered) return; // moving an element in the page shouldn't render it again
    this.rendered = true;
    this.innerHTML = String(this.render());
    this.afterRender();
  }

  afterRender() {}
}
