(() => {
  "use strict";

  // All response text enters the document as text nodes, including raw HTML.
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function link(label, href, fallback) {
    let url;
    try {
      url = new URL(href);
    } catch {
      return fallback;
    }
    if (url.protocol !== "https:" || url.username || url.password) return fallback;
    const anchor = el("a", "", label);
    anchor.href = url.href;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer nofollow ugc";
    anchor.title = url.hostname;
    return anchor;
  }

  function inline(parent, text, depth = 0) {
    if (depth > 4) return parent.append(text);
    const tokens = /\\([\\`*_[\]|])|(`{1,3})([^`\n]+)\2|\[([^[\]\n]+)\]\((https:\/\/(?:[^\s()<>]|\([^\s()<>]*\))+)\)|(https:\/\/[^\s<>"'`]+)|(\*\*|__|\*|_)(?=\S)([^\n]+?)(?<!\s)\7/gi;
    let offset = 0;
    for (const match of text.matchAll(tokens)) {
      const [raw, escaped, , code, label, href, auto, marker, content] = match;
      parent.append(text.slice(offset, match.index));
      offset = match.index + raw.length;
      if (escaped) parent.append(escaped);
      else if (code) parent.append(el("code", "", code));
      else if (label) parent.append(link(label, href, raw));
      else if (auto) {
        const clean = auto.replace(/[.,;:!?)\]]+$/, "");
        parent.append(link(clean, clean, clean), auto.slice(clean.length));
      } else if (marker.startsWith("_") && /\w/.test(text[match.index - 1] || "")) {
        parent.append(raw);
      } else {
        const emphasis = el(marker.length === 2 ? "strong" : "em");
        inline(emphasis, content, depth + 1);
        parent.append(emphasis);
      }
    }
    parent.append(text.slice(offset));
  }

  function highlight(code, source, language) {
    if (!/^(?:js|jsx|javascript|ts|tsx|typescript|python|py|json|java|go|rust|rs|c|cpp|c\+\+|cs|c#|bash|sh|shell|sql)$/.test(language)) {
      code.textContent = source;
      return;
    }
    const tokens = /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\\n])*`)|(\/\/[^\n]*|#[^\n]*|-- [^\n]*)|\b(\d+(?:\.\d+)?|true|false|null|none|undefined)\b|\b(?:async|await|break|case|catch|class|const|continue|def|else|export|extends|finally|fn|for|from|function|if|import|in|interface|let|new|of|public|return|select|static|switch|throw|try|type|var|where|while|with|yield)\b/gi;
    let offset = 0;
    for (const match of source.matchAll(tokens)) {
      const kind = match[1] ? "string" : match[2] ? "comment" : match[3] ? "value" : "keyword";
      code.append(source.slice(offset, match.index), el("span", "md-" + kind, match[0]));
      offset = match.index + match[0].length;
    }
    code.append(source.slice(offset));
  }

  function codeBlock(language, source) {
    const figure = el("figure", "md-code");
    const header = el("figcaption");
    const button = el("button", "md-copy", "Copy code");
    button.type = "button";
    button.setAttribute("aria-live", "polite");
    header.append(el("span", "", language || "Code"), button);
    const pre = el("pre");
    pre.tabIndex = 0;
    const code = el("code");
    highlight(code, source, language.toLowerCase());
    pre.append(code);
    figure.append(header, pre);
    let timer;
    button.addEventListener("click", async () => {
      clearTimeout(timer);
      try {
        await navigator.clipboard.writeText(source);
        button.textContent = "Copied";
      } catch {
        window.getSelection?.()?.selectAllChildren(code);
        button.textContent = "Copy manually";
      }
      timer = setTimeout(() => { button.textContent = "Copy code"; }, 2400);
    });
    return figure;
  }

  function cells(line) {
    return line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(value => value.trim());
  }

  function tableHeader(lines, index) {
    const divider = lines[index + 1];
    if (!divider || !divider.includes("|") || !lines[index].includes("|")) return null;
    const columns = cells(divider);
    if (!columns.every(cell => /^:?-{3,}:?$/.test(cell)) || columns.length !== cells(lines[index]).length) return null;
    return columns.map(cell => cell.endsWith(":") ? (cell.startsWith(":") ? "center" : "right") : "left");
  }

  function tableBlock(parent, lines, index, alignment) {
    const wrap = el("div", "md-table");
    wrap.tabIndex = 0;
    wrap.setAttribute("role", "region");
    wrap.setAttribute("aria-label", "Table");
    const table = el("table");
    const head = el("thead");
    const body = el("tbody");
    function row(values, section, tag) {
      const tr = el("tr");
      values.forEach((value, i) => {
        const cell = el(tag, "md-" + alignment[i]);
        if (tag === "th") cell.scope = "col";
        inline(cell, value);
        tr.append(cell);
      });
      section.append(tr);
    }
    row(cells(lines[index]), head, "th");
    index += 2;
    while (index < lines.length && lines[index].includes("|")) {
      const values = cells(lines[index]);
      if (values.length !== alignment.length) break;
      row(values, body, "td");
      index++;
    }
    table.append(head, body);
    wrap.append(table);
    parent.append(wrap);
    return index;
  }

  const fence = /^ {0,3}(`{3,}|~{3,})\s*([\w.+#-]{0,32})\s*$/;
  const heading = /^ {0,3}(#{1,6})\s+(.+)$/;
  const listItem = /^( *)([-*+]|\d{1,9}[.)])\s+(.+)$/;
  const quote = /^ {0,3}> ?/;
  const rule = /^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/;
  const startsBlock = line => fence.test(line) || heading.test(line) || quote.test(line) || listItem.test(line) || rule.test(line);

  function listBlock(parent, lines, index, first, depth) {
    const ordered = /^\d/.test(first[2]);
    const list = el(ordered ? "ol" : "ul");
    if (ordered) list.start = parseInt(first[2], 10);
    while (index < lines.length) {
      const item = listItem.exec(lines[index]);
      if (!item || item[1] !== first[1] || /^\d/.test(item[2]) !== ordered) break;
      const content = [item[3]];
      index++;
      while (index < lines.length) {
        const next = lines[index];
        if (!next.trim() && /^ +\S/.test(lines[index + 1] || "")) {
          content.push("");
        } else if (next.search(/\S/) > item[1].length) {
          content.push(next.slice(Math.min(next.search(/\S/), item[1].length + item[2].length + 1)));
        } else break;
        index++;
      }
      const li = el("li");
      blocks(li, content, depth + 1);
      list.append(li);
      if (index < lines.length && !lines[index].trim() && listItem.test(lines[index + 1] || "")) index++;
    }
    parent.append(list);
    return index;
  }

  function blocks(parent, lines, depth = 0) {
    if (depth > 6) return parent.append(lines.join("\n"));
    let index = 0;
    while (index < lines.length) {
      const line = lines[index];
      if (!line.trim()) { index++; continue; }
      const opening = fence.exec(line);
      const title = heading.exec(line);
      const item = listItem.exec(line);
      const columns = tableHeader(lines, index);
      if (opening) {
        const end = new RegExp("^ {0,3}" + opening[1][0] + "{" + opening[1].length + ",}\\s*$");
        const start = ++index;
        while (index < lines.length && !end.test(lines[index])) index++;
        parent.append(codeBlock(opening[2], lines.slice(start, index).join("\n")));
        index++;
      } else if (title) {
        const tag = el("h" + Math.min(6, title[1].length + 1));
        inline(tag, title[2]);
        parent.append(tag);
        index++;
      } else if (rule.test(line)) {
        parent.append(el("hr"));
        index++;
      } else if (quote.test(line)) {
        const quoted = [];
        while (index < lines.length && quote.test(lines[index])) quoted.push(lines[index++].replace(quote, ""));
        const block = el("blockquote");
        blocks(block, quoted, depth + 1);
        parent.append(block);
      } else if (item) {
        index = listBlock(parent, lines, index, item, depth);
      } else if (columns) {
        index = tableBlock(parent, lines, index, columns);
      } else {
        const start = index++;
        while (index < lines.length && lines[index].trim() && !startsBlock(lines[index]) && !tableHeader(lines, index)) index++;
        const paragraph = el("p");
        inline(paragraph, lines.slice(start, index).join("\n"));
        parent.append(paragraph);
      }
    }
  }

  window.renderMarkdown = (container, text) => {
    const fragment = document.createDocumentFragment();
    blocks(fragment, String(text ?? "").replace(/\r\n?/g, "\n").split("\n"));
    container.classList.add("markdown");
    container.replaceChildren(fragment);
  };
})();
