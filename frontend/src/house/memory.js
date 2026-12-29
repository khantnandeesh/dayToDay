import { api } from '@/lib/api';

const LISTS = { open: 60, dark: 2000, seen: 2000 };

/** How the house was left. Changes are sent to the server a moment after they happen, and at once when the page is closed. */
export class Memory {
  constructor(saved, onChange = () => {}) {
    this.state = { locked: false, drawn: false, open: [], dark: [], seen: [], ...saved };
    this.keeps = Boolean(saved); // without knowing what was there, nothing is written over it
    this.changed = new Set();
    this.onChange = onChange;
  }

  has(list, id) {
    return this.state[list].includes(id);
  }

  mark(list, id, on = true) {
    if (this.has(list, id) === on && list !== 'open') return;
    const others = this.state[list].filter((entry) => entry !== id);
    this.put({ [list]: on ? [...others, id].slice(-LISTS[list]) : others });
  }

  put(change) {
    Object.assign(this.state, change);
    for (const name of Object.keys(change)) this.changed.add(name);
    if (!('spot' in change)) this.onChange(this.state);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.save(), 1200);
  }

  async save(options) {
    clearTimeout(this.timer);
    if (!this.keeps || !this.changed.size) return;
    const names = [...this.changed];
    this.changed.clear();
    try {
      await api.patch('/house', Object.fromEntries(names.map((name) => [name, this.state[name]])), options);
    } catch {
      for (const name of names) this.changed.add(name); // goes along with the next change
    }
  }
}
