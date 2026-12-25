# MediaPipe

Moti includes these unmodified parts of MediaPipe, a Google project, under the
Apache License 2.0. See the accompanying LICENSE-APACHE-2.0.txt.

- The npm packages `@mediapipe/pose` 0.5.1675469404 and `@mediapipe/tasks-vision` 0.10.32
- The Python package `mediapipe` 0.10.21 and its hand models, in the keyboard analyzer
- `face_landmarker.task`, the pretrained Face Landmarker float16 version 1 task bundle,
  downloaded on 2026-09-19 from:

https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task

SHA-256: 64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff

The model cards of the Face Landmarker also state the Apache License 2.0:

- https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MediaPipe%20Face%20Mesh%20V2.pdf
- https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Blendshape%20V2.pdf
- https://github.com/google-ai-edge/mediapipe

The Moti eye-habits rules are application-specific additions. They are not
Google-endorsed clinical interpretations of the model output.
