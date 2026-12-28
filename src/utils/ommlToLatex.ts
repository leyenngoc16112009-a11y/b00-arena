/** Đổi công thức Word (OMML) sang LaTeX. mammoth bỏ qua OMML nên phải đổi trước khi đọc file. */

const MATH_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/math';

const SYMBOLS: Record<string, string> = {
  '×': '\\times ', '÷': '\\div ', '±': '\\pm ', '·': '\\cdot ', '⋅': '\\cdot ', '∙': '\\cdot ',
  '≤': '\\le ', '≥': '\\ge ', '≠': '\\ne ', '≈': '\\approx ', '≡': '\\equiv ', '∞': '\\infty ',
  '→': '\\to ', '⇒': '\\Rightarrow ', '⇔': '\\Leftrightarrow ', '⇌': '\\rightleftharpoons ',
  '∈': '\\in ', '∉': '\\notin ', '∩': '\\cap ', '∪': '\\cup ', '⊂': '\\subset ', '∅': '\\emptyset ',
  '⊥': '\\perp ', '∥': '\\parallel ', '∠': '\\angle ', '°': '^{\\circ}', '∀': '\\forall ', '∃': '\\exists ',
  'α': '\\alpha ', 'β': '\\beta ', 'γ': '\\gamma ', 'δ': '\\delta ', 'ε': '\\varepsilon ',
  'θ': '\\theta ', 'λ': '\\lambda ', 'μ': '\\mu ', 'π': '\\pi ', 'ρ': '\\rho ', 'σ': '\\sigma ',
  'φ': '\\varphi ', 'ω': '\\omega ', 'Δ': '\\Delta ', 'Σ': '\\Sigma ', 'Ω': '\\Omega ',
  '−': '-', '′': "'", '%': '\\%', '#': '\\#', '&': '\\&', '{': '\\{', '}': '\\}',
};

const NARY: Record<string, string> = {
  '∑': '\\sum', '∏': '\\prod', '∫': '\\int', '∬': '\\iint', '∭': '\\iiint', '⋃': '\\bigcup', '⋂': '\\bigcap',
};

const ACCENTS: Record<string, string> = {
  '\u20D7': '\\vec', '\u0305': '\\overline', '\u0304': '\\bar', '\u0302': '\\hat', '\u0303': '\\tilde', '\u0307': '\\dot',
};

const DELIMITERS: Record<string, string> = { '{': '\\{', '}': '\\}', '‖': '\\|', '': '.' };

const FUNCTIONS = /^(?:sin|cos|tan|cot|log|ln|lim|max|min|exp|arcsin|arccos|arctan)$/;

function children(el: Element, name?: string): Element[] {
  return Array.from(el.children).filter(
    (c) => c.namespaceURI === MATH_NS && (!name || c.localName === name)
  );
}

function child(el: Element, name: string): Element | undefined {
  return children(el, name)[0];
}

/** Đọc m:val của một thuộc tính trong khối *Pr; undefined nếu không khai báo. */
function prop(el: Element, prName: string, name: string): string | undefined {
  const node = child(el, prName);
  const target = node && child(node, name);
  return target ? (target.getAttributeNS(MATH_NS, 'val') ?? '') : undefined;
}

function runText(el: Element): string {
  const raw = children(el, 't')
    .map((t) => t.textContent ?? '')
    .join('');
  if (/[À-ỹ]/.test(raw)) return `\\text{${raw}}`;
  return Array.from(raw, (ch) => SYMBOLS[ch] ?? ch).join('');
}

function part(el: Element, name: string): string {
  const node = child(el, name);
  return node ? convertChildren(node) : '';
}

function convertChildren(el: Element): string {
  return children(el).map(convert).join('');
}

function convert(el: Element): string {
  const e = () => part(el, 'e');
  switch (el.localName) {
    case 'r':
      return runText(el);
    case 'f':
      return prop(el, 'fPr', 'type') === 'noBar'
        ? `\\binom{${part(el, 'num')}}{${part(el, 'den')}}`
        : `\\frac{${part(el, 'num')}}{${part(el, 'den')}}`;
    case 'sSup':
      return `{${e()}}^{${part(el, 'sup')}}`;
    case 'sSub':
      return `{${e()}}_{${part(el, 'sub')}}`;
    case 'sSubSup':
      return `{${e()}}_{${part(el, 'sub')}}^{${part(el, 'sup')}}`;
    case 'sPre':
      return `{}_{${part(el, 'sub')}}^{${part(el, 'sup')}}{${e()}}`;
    case 'rad': {
      const deg = part(el, 'deg');
      return deg ? `\\sqrt[${deg}]{${e()}}` : `\\sqrt{${e()}}`;
    }
    case 'nary': {
      const op = NARY[prop(el, 'naryPr', 'chr') ?? '∫'] ?? '\\int';
      const sub = part(el, 'sub');
      const sup = part(el, 'sup');
      return `${op}${sub ? `_{${sub}}` : ''}${sup ? `^{${sup}}` : ''} ${e()}`;
    }
    case 'd': {
      const open = prop(el, 'dPr', 'begChr') ?? '(';
      const close = prop(el, 'dPr', 'endChr') ?? ')';
      const body = children(el, 'e').map(convertChildren).join(prop(el, 'dPr', 'sepChr') || '|');
      return `\\left${DELIMITERS[open] ?? open}${body}\\right${DELIMITERS[close] ?? close}`;
    }
    case 'func': {
      const name = part(el, 'fName').trim();
      return `${FUNCTIONS.test(name) ? `\\${name}` : name} ${e()}`;
    }
    case 'limLow': {
      const base = e().trim();
      return `${FUNCTIONS.test(base) ? `\\${base}` : base}_{${part(el, 'lim')}}`;
    }
    case 'limUpp':
      return `\\overset{${part(el, 'lim')}}{${e()}}`;
    case 'acc':
      return `${ACCENTS[prop(el, 'accPr', 'chr') ?? '\u0302'] ?? '\\hat'}{${e()}}`;
    case 'bar':
      return prop(el, 'barPr', 'pos') === 'top' ? `\\overline{${e()}}` : `\\underline{${e()}}`;
    case 'groupChr':
      return prop(el, 'groupChrPr', 'chr') === '→'
        ? `\\overrightarrow{${e()}}`
        : `\\underbrace{${e()}}`;
    case 'm':
      return `\\begin{matrix}${children(el, 'mr')
        .map((row) => children(row, 'e').map(convertChildren).join(' & '))
        .join(' \\\\ ')}\\end{matrix}`;
    case 'eqArr':
      return `\\begin{array}{l}${children(el, 'e').map(convertChildren).join(' \\\\ ')}\\end{array}`;
    default:
      return el.localName.endsWith('Pr') ? '' : convertChildren(el);
  }
}

/** Thay mọi m:oMath trong word/document.xml bằng một run chữ dạng `$latex$`. */
export function replaceOmmlWithLatex(doc: Document, wordNs: string): void {
  Array.from(doc.getElementsByTagNameNS(MATH_NS, 'oMath')).forEach((math) => {
    const latex = convertChildren(math).replace(/\s+/g, ' ').trim();
    const run = doc.createElementNS(wordNs, 'w:r');
    const text = doc.createElementNS(wordNs, 'w:t');
    text.setAttribute('xml:space', 'preserve');
    text.textContent = latex ? `$${latex}$` : '';
    run.appendChild(text);
    math.replaceWith(run);
  });
  // Khối công thức đứng riêng dòng: mammoth chỉ đọc run nằm trực tiếp trong đoạn
  Array.from(doc.getElementsByTagNameNS(MATH_NS, 'oMathPara')).forEach((para) => {
    para.replaceWith(...Array.from(para.childNodes).filter((n) => (n as Element).localName === 'r'));
  });
}
