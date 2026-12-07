# Alien Artifact — G0698

Space · Hard · Team T174

Operate unknown controls by interpreting feedback.

## Play

Open `index.html` in a browser, or serve the folder statically:

```
python -m http.server 8000
```

Click a control (or press `1`–`4`) to cycle it. `Space` restarts after a round.

## Rules

- Four controls with four positions each (`0`–`3`), none labelled.
- Three hidden fields — **FLUX**, **GRAV**, **ECHO** — each driven by a different
  mix of the controls, plus a baseline of 40.
- Each move reports resonance per field: a bar showing closeness and an arrow
  showing whether that field got **hotter** (▲) or **colder** (▼).
- Lock all three fields within tolerance (5 points) to open the artifact.
- One control in the panel is inert — identifying it is part of the puzzle.
- 14 moves. Run out and the artifact destabilises.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | HUD, canvas stage, field and control panels |
| `styles.css` | Panel and control styling |
| `game.js` | Hidden field model, feedback, rendering |

## Implementation notes

- The secret configuration generates the target, so every board is reachable
  by construction (the target is `read(secret)`).
- Feedback compares the new absolute distance per field against the previous
  reading, which makes hill-climbing possible without revealing direction.
