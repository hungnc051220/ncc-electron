import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export interface SearchMatch {
  from: number;
  to: number;
}

export interface SearchReplaceStorage {
  term: string;
  caseSensitive: boolean;
  results: SearchMatch[];
  current: number;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    searchReplace: {
      setSearchTerm: (term: string, caseSensitive?: boolean) => ReturnType;
      findNext: () => ReturnType;
      findPrevious: () => ReturnType;
      replaceCurrent: (replacement: string) => ReturnType;
      replaceAll: (replacement: string) => ReturnType;
      clearSearch: () => ReturnType;
    };
  }
  interface Storage {
    searchReplace: SearchReplaceStorage;
  }
}

const searchKey = new PluginKey("newsSearchReplace");

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Tìm trong từng khối văn bản (không vượt qua ranh giới đoạn, ảnh). */
export const findMatches = (doc: PMNode, term: string, caseSensitive: boolean): SearchMatch[] => {
  if (!term) return [];
  const pattern = new RegExp(escapeRegExp(term), caseSensitive ? "g" : "gi");
  const results: SearchMatch[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let text = "";
    const offsets: number[] = [];
    node.forEach((child, offset) => {
      if (!child.isText) {
        text += "￼";
        offsets.push(pos + 1 + offset);
        return;
      }
      for (let index = 0; index < child.text!.length; index++) {
        text += child.text![index];
        offsets.push(pos + 1 + offset + index);
      }
    });
    for (const match of text.matchAll(pattern)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      results.push({ from: offsets[start], to: offsets[end - 1] + 1 });
    }
    return false;
  });
  return results;
};

/** Tìm kiếm và thay thế, tô sáng kết quả bằng decoration (không đổi nội dung). */
export const SearchReplace = Extension.create<object, SearchReplaceStorage>({
  name: "searchReplace",

  addStorage() {
    return { term: "", caseSensitive: false, results: [], current: 0 };
  },

  addCommands() {
    const refresh = (storage: SearchReplaceStorage, doc: PMNode) => {
      storage.results = findMatches(doc, storage.term, storage.caseSensitive);
      if (storage.current >= storage.results.length) storage.current = 0;
    };
    const focusCurrent =
      (storage: SearchReplaceStorage) =>
      ({ tr, dispatch }) => {
        const match = storage.results[storage.current];
        if (!match) return false;
        if (dispatch) {
          tr.setSelection(TextSelection.create(tr.doc, match.from, match.to));
          tr.scrollIntoView();
          tr.setMeta(searchKey, true);
        }
        return true;
      };
    return {
      setSearchTerm:
        (term, caseSensitive = false) =>
        ({ state, tr, dispatch }) => {
          this.storage.term = term;
          this.storage.caseSensitive = caseSensitive;
          this.storage.current = 0;
          refresh(this.storage, state.doc);
          if (dispatch) dispatch(tr.setMeta(searchKey, true));
          return true;
        },
      findNext: () => (props) => {
        const total = this.storage.results.length;
        if (!total) return false;
        this.storage.current = (this.storage.current + 1) % total;
        return focusCurrent(this.storage)(props);
      },
      findPrevious: () => (props) => {
        const total = this.storage.results.length;
        if (!total) return false;
        this.storage.current = (this.storage.current - 1 + total) % total;
        return focusCurrent(this.storage)(props);
      },
      replaceCurrent:
        (replacement) =>
        ({ state, tr, dispatch }) => {
          const match = this.storage.results[this.storage.current];
          if (!match) return false;
          if (dispatch) {
            const marks = state.doc.resolve(match.from).marks();
            if (replacement)
              tr.replaceWith(match.from, match.to, state.schema.text(replacement, marks));
            else tr.delete(match.from, match.to);
            dispatch(tr);
          }
          return true;
        },
      replaceAll:
        (replacement) =>
        ({ state, tr, dispatch }) => {
          const results = this.storage.results;
          if (!results.length) return false;
          if (dispatch) {
            for (const match of [...results].reverse()) {
              const marks = state.doc.resolve(match.from).marks();
              if (replacement)
                tr.replaceWith(match.from, match.to, state.schema.text(replacement, marks));
              else tr.delete(match.from, match.to);
            }
            dispatch(tr);
          }
          return true;
        },
      clearSearch:
        () =>
        ({ tr, dispatch }) => {
          this.storage.term = "";
          this.storage.results = [];
          this.storage.current = 0;
          if (dispatch) dispatch(tr.setMeta(searchKey, true));
          return true;
        }
    };
  },

  addProseMirrorPlugins() {
    const storage = this.storage;
    return [
      new Plugin({
        key: searchKey,
        state: {
          init: () => DecorationSet.empty,
          apply: (tr, previous, _oldState, newState) => {
            if (!tr.docChanged && !tr.getMeta(searchKey)) return previous;
            if (tr.docChanged) {
              storage.results = findMatches(newState.doc, storage.term, storage.caseSensitive);
              if (storage.current >= storage.results.length) storage.current = 0;
            }
            return DecorationSet.create(
              newState.doc,
              storage.results.map((match, index) =>
                Decoration.inline(match.from, match.to, {
                  class:
                    index === storage.current ? "search-match search-match-current" : "search-match"
                })
              )
            );
          }
        },
        props: {
          decorations: (state) => searchKey.getState(state)
        }
      })
    ];
  }
});
