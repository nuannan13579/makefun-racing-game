// Keyboard (and click-to-start) input for Dustline GP. Keys are tracked as a
// held set so the car reads the same state every physics step; edge presses
// (ENTER, M) are consumed once by the main loop.

const KEYMAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'handbrake',
};

export function makeInput() {
  return {
    held: new Set(),
    pressed: new Set(),
    /** The driving state the physics step reads. */
    driving() {
      return {
        up: this.held.has('up'),
        down: this.held.has('down'),
        left: this.held.has('left'),
        right: this.held.has('right'),
        handbrake: this.held.has('handbrake'),
      };
    },
    /** True once for a key pressed since the last check (ENTER, M, ...). */
    consume(code) {
      if (this.pressed.has(code)) {
        this.pressed.delete(code);
        return true;
      }
      return false;
    },
    attach(onFirstGesture) {
      let gestured = false;
      const gesture = () => {
        if (!gestured) {
          gestured = true;
          onFirstGesture();
        }
      };
      window.addEventListener('keydown', (event) => {
        gesture();
        if (event.code === 'Space') event.preventDefault();
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
        const action = KEYMAP[event.code];
        if (action) {
          if (!event.repeat) this.pressed.add(action);
          this.held.add(action);
        }
        if (event.code === 'Enter' && !event.repeat) this.pressed.add('enter');
        if (event.code === 'KeyM' && !event.repeat) this.pressed.add('mute');
      });
      window.addEventListener('keyup', (event) => {
        const action = KEYMAP[event.code];
        if (action) this.held.delete(action);
      });
      window.addEventListener('blur', () => this.held.clear());
      window.addEventListener('pointerdown', gesture);
    },
  };
}
