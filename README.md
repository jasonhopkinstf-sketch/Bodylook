# Bodylook

A see-through working model of the human body that runs in a web browser, on a phone or a computer: https://jasonhopkinstf-sketch.github.io/Bodylook/

- **Layers:** skin, muscles, skeleton, organs, heart, lungs, blood vessels and brain. Each one can be on, see-through or off, and there are one-tap views for muscles, bones, organs, heart and blood, heart and lungs, and the brain.
- **Movement:** the body stands, walks or runs in place, and every layer moves with it. A speed slider slows it down.
- **Exercises and stretches:** squat, calf raise and arm curl light up the working muscles in orange; thigh stretch, toe touch and side stretch show the stretching muscles in blue.
- **Muscle fibres:** each muscle shows fine grooves that follow the way its fibres run.
- **Heart and lungs:** the heart squeezes (top chambers, then bottom chambers) and the lungs, diaphragm and chest wall move with each breath. Heart rate and breathing rate rise when it walks or runs, and settle again when it stops.
- **Blood flow:** red (oxygen-rich) and blue (oxygen-poor) blood moves from the heart to the lungs, back to the heart, out to the legs, arms, head, kidneys and gut, and back again, surging with each beat.
- **Up close:** tapping the lungs, a muscle, the small intestine or the brain offers an animated drawing of what happens inside: oxygen crossing an air sac, muscle filaments sliding, food taken in by a villus, a signal crossing a synapse.
- **Tap to learn:** tap any part to see its name and a short note on what it does, and whether it is working or stretching in the current exercise.

| Whole body | Heart and blood | Walking | Running |
| --- | --- | --- | --- |
| ![Whole body](docs/whole-body.jpg) | ![Heart and blood](docs/heart-and-blood.jpg) | ![Walking](docs/walking-muscles.jpg) | ![Running](docs/running-bones.jpg) |

The anatomy comes from [BodyParts3D](https://lifesciencedb.jp/bp3d/) (CC BY 4.0). See [ATTRIBUTION.md](ATTRIBUTION.md). The movement, heartbeat, breathing and blood flow are simplified models for showing how things work, not a medical simulation.

## Run it

```
npm install
npm run dev
```

Then open the address it prints. `npm run build` makes a static site in `dist/`.

Links can open a set view, for example `?preset=circulation`, `?preset=muscles&move=walk&view=side`. Presets: `whole`, `muscles`, `bones`, `organs`, `circulation`, `breathing`, `brain`. Views: `front`, `side`, `back`, `torso`, `chest`, `head`. Moves: `stand`, `walk`, `run`, `squat`, `calfraise`, `curl`, `quadstretch`, `hamstretch`, `sidestretch`.

## Rebuild the model

The packed model in `public/model/` is made from the BodyParts3D STL files:

```
git clone https://github.com/Kevin-Mattheus-Moerman/bodyparts3d
node tools/prepare.mjs bodyparts3d/assets/BodyParts3D_data cache
node tools/build.mjs cache public/model
```

`prepare.mjs` converts and simplifies each part and sorts it into a layer (`tools/classify.mjs`). `build.mjs` finds the joints from the bones, works out how each vertex moves with the skeleton, traces the blood-flow paths along the vessels and packs everything into one compressed file.
