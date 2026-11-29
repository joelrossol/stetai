"use client";

import { Mark, mergeAttributes, Node } from "@tiptap/core";
import { Placeholder } from "@tiptap/extensions";
import StarterKit from "@tiptap/starter-kit";
import { safeUrl } from "@/lib/url";

const SIZES = ["", "wide", "left", "right"];
const data = (name: string, fallback = "") => ({
  default: fallback,
  parseHTML: (el: HTMLElement) => el.getAttribute(`data-${name}`) ?? fallback,
  renderHTML: (a: Record<string, unknown>) => (a[name] ? { [`data-${name}`]: a[name] } : {}),
});

/** A picture with a caption you can type in. */
const Figure = Node.create({
  name: "figure",
  group: "block",
  content: "text*",
  marks: "",
  draggable: true,
  isolating: true,
  defining: true,
  addAttributes() {
    return {
      src: { default: "", parseHTML: (el) => el.querySelector("img")?.getAttribute("src") ?? "", renderHTML: () => ({}) },
      alt: { default: "", parseHTML: (el) => el.querySelector("img")?.getAttribute("alt") ?? "", renderHTML: () => ({}) },
      size: { default: "", parseHTML: (el) => SIZES.find((s) => s && el.classList.contains(s)) ?? "", renderHTML: () => ({}) },
    };
  },
  parseHTML() {
    return [{ tag: "figure.img", contentElement: "figcaption" }];
  },
  renderHTML({ node }) {
    return [
      "figure",
      { class: `img ${node.attrs.size}`.trim() },
      ["img", { src: node.attrs.src, alt: node.attrs.alt, draggable: "false", contenteditable: "false" }],
      ["figcaption", { "data-ph": node.content.size ? null : "Add a caption and credit" }, 0],
    ];
  },
});

const PullQuote = Node.create({
  name: "pullQuote",
  group: "block",
  content: "inline*",
  defining: true,
  addAttributes() {
    return {
      align: {
        default: "",
        parseHTML: (el) => (el.classList.contains("left") ? "left" : el.classList.contains("right") ? "right" : ""),
        renderHTML: () => ({}),
      },
    };
  },
  parseHTML() {
    return [{ tag: "aside.pull" }];
  },
  renderHTML({ node }) {
    return ["aside", { class: `pull ${node.attrs.align}`.trim() }, 0];
  },
});

/** A quotation from the saved library. It keeps its source, and reviews never change its words. */
const SourceQuote = Node.create({
  name: "sourceQuote",
  group: "block",
  content: "inline*",
  defining: true,
  addAttributes() {
    return { savedId: data("savedId"), source: data("source"), title: data("title"), url: data("url") };
  },
  parseHTML() {
    return [{ tag: "blockquote.sq", contentElement: "p" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const cite = [node.attrs.source, node.attrs.title].filter(Boolean).join(", ");
    const url = safeUrl(node.attrs.url);
    return [
      "blockquote",
      mergeAttributes(HTMLAttributes, { class: "sq" }),
      ["p", 0],
      [
        "cite",
        { contenteditable: "false" },
        url ? ["a", { href: url, target: "_blank", rel: "noopener noreferrer" }, cite || url] : cite,
      ],
    ];
  },
});

/** A saved video or post, shown as a card. */
const Embed = Node.create({
  name: "embed",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return { savedId: data("savedId"), title: data("title"), source: data("source"), kind: data("kind"), url: data("url") };
  },
  parseHTML() {
    return [{ tag: "figure.emb" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      "figure",
      mergeAttributes(HTMLAttributes, { class: "emb" }),
      ["b", node.attrs.title],
      ["small", [node.attrs.source, node.attrs.kind].filter(Boolean).join(" · ")],
    ];
  },
});

const Footnote = Node.create({
  name: "footnote",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes() {
    return {
      text: { default: "", parseHTML: (el) => el.getAttribute("data-text") ?? "", renderHTML: (a) => ({ "data-text": a.text }) },
    };
  },
  parseHTML() {
    return [{ tag: "sup.fn" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["sup", mergeAttributes(HTMLAttributes, { class: "fn", role: "button", "aria-label": "Footnote" })];
  },
});

const Locked = Mark.create({
  name: "locked",
  inclusive: false,
  parseHTML() {
    return [{ tag: "span.locked" }];
  },
  renderHTML() {
    return ["span", { class: "locked", title: "Locked. Reviews won’t change this." }, 0];
  },
});

export const extensions = (placeholder: string) => [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    link: {
      openOnClick: false,
      autolink: true,
      defaultProtocol: "https",
      protocols: ["http", "https"],
      isAllowedUri: (url) => safeUrl(url) !== null,
      HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" },
    },
  }),
  Placeholder.configure({
    placeholder: ({ node }) =>
      node.type.name === "heading" ? "Heading" : node.type.name === "pullQuote" ? "The line worth stopping for" : placeholder,
  }),
  Figure,
  PullQuote,
  SourceQuote,
  Embed,
  Footnote,
  Locked,
];
