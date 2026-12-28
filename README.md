# Panasonic RC-1091 "Spencer" in 3D

An interactive 3D model of a 1970s triangular Panasonic clock radio, built with [Three.js](https://threejs.org/).

**[Play with the radio](https://angelofthe510.github.io/clock-radio-3d/)**

- Drag the background to look around it.
- Drag the knobs to tune the radio, change the volume, switch between AUTO, OFF and ON, or set the time and alarm.
- The AM tuning drum uses full kHz markings from 540 to 1600, with 10 kHz ticks and a 525–1605 kHz receiver sweep matching the reproduction rear-plate specification.
- Use the buttons along the bottom to change the view, swing out the hanger or test the alarm.
- Tune to 960 kHz or press **KABL 960**, then choose **Open live player** to listen via KABL’s external online player in a separate tab. The radio’s knobs do not control the separate player; an AUTO alarm at a live preset uses the built-in buzzer. The other six simulated stations continue to work offline.

## Run it on your computer

You need [Node.js](https://nodejs.org/).

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

Every push to `main` publishes the site through GitHub Pages.

This is a personal project and is not affiliated with Panasonic.
