# Traffic Wave Lab

Traffic Wave Lab (“Where did the traffic come from?”) is an interactive, right-to-left Persian simulation of stop-and-go traffic on a single-lane ring. Run the same one-second braking pulse in light and dense traffic, follow the marked car, and compare its forward motion with the developing slowdown on the space–time chart.

[Open the Persian simulator](https://alinazariii.github.io/traffic-wave-fa/)

## Run locally

Use Node.js 20 or later. There are no packages to install or build steps.

```sh
npm start
```

Open [http://127.0.0.1:4173/traffic-wave-fa/](http://127.0.0.1:4173/traffic-wave-fa/). The local server serves the static files under the repository prefix used by GitHub Pages. Set `PORT` if port 4173 is in use. The site works with any static HTTP server and needs no backend or third-party network requests.

## Numerical tests

```sh
npm test
```

The tests cover uniform equilibrium, the two preset responses, a backward-moving slowdown crossing the ring seam, repeatability, immediate braking, ballistic stopping, collision protection, and clock behavior at different refresh rates.

To verify the browser experience, load the local or published URL in a fresh session at approximately 360, 768, and 1440 px. Start the dense experiment and check the brake marker at simulation time 5 s. Pause and resume, then trigger a manual brake. Switch to the light preset and back to dense, and change the sliders to confirm the chart restarts at zero. Verify keyboard focus, touch controls, reduced-motion idle startup, and a clean browser console and network log.

## Model and calibration

`site/engine.js` implements the [Intelligent Driver Model](https://traffic-simulation.de/info/info_IDM.html) in meters and seconds. Cars start evenly spaced at the numerical equilibrium speed for the specified headway. Each 0.05-second step computes accelerations from the same snapshot and applies the ballistic update together. The marked car receives the scheduled pulse at simulation time 5 seconds, holding its acceleration at or below −2 m/s² for 1 second. The display converts speeds to km/h. The browser renders the road and bounded space–time history from the same simulation.

| Setting | Value |
| --- | --- |
| Ring circumference and car length | 230 m and 4.5 m |
| Light and dense presets | 8 and 22 cars |
| Desired open-road speed | 12 m/s |
| Standstill gap and preset desired time headway | 2 m and 0.8 s |
| Normal acceleration and comfortable deceleration | 0.7 and 2 m/s² |
| Adjustable car count and desired time headway | 6–26 cars and 0.55–1.4 s |

The original proposed parameters produced the intended contrast and were retained. Measured population speed deviations are in m/s.

| Preset | At 15 s | At 60 s |
| --- | ---: | ---: |
| Light | 0.1071 | 0.0375 |
| Dense | 0.5120 | 2.7533 |

During the dense run, the speed-weighted center of the slowdown moves about 185 m backward between 8 and 56 seconds when ring crossings are unwrapped. Over the same interval, the marked car advances about 231 m. The tests use a circular centroid weighted by the squared speed deficit once the deficit exceeds 0.35 m/s. The simulation uses instantaneous IDM observations and exposes desired time headway as the adjustable driver parameter.

This demo is inspired by [Sugiyama et al. (2008), New Journal of Physics 10, 033001](https://doi.org/10.1088/1367-2630/10/3/033001) ([open full text](https://ir.library.osaka-u.ac.jp/repo/ouka/all/93262/?lang=1)). The experiment used 22 real cars on a 230 m ring and observed a jam emerging from fluctuations. The demo uses a prescribed braking pulse to make the comparison repeatable. Its trajectories, speeds, and growth times are model outputs.

## GitHub Pages

The published files are the contents of `site/`. To publish a new revision from a clean committed `main`:

```sh
git subtree push --prefix=site origin gh-pages
```

In the repository’s [GitHub Pages settings](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site), select **Deploy from a branch**, **gh-pages**, and **/ (root)**. The branch includes `.nojekyll` and uses relative asset URLs.

The bundled [Vazirmatn](https://github.com/rastikerdar/vazirmatn) variable font is distributed under the [SIL Open Font License](site/fonts/OFL.txt).
