# Fling Control

Fling Control is a built-in Robad experience registered by the server. It is not a standalone HTML page.

## Course

- A 30-step staircase reaches the raised tower.
- The tower has four supports, a raised deck and an open front edge.
- A physical Robad Seat is placed on the tower deck and uses the existing sit interaction.
- A large cyan launch block begins at the open front edge. It is 60 studs long and 20 studs wide.

## Launch physics

Touching the fling surface on landing asks the server to send the existing physics:fling event. The launch travels forward along the course at a high horizontal speed, adds upward velocity, retains rotation and remains active for about 8.5 seconds. Server-side bounds are applied to all launch values.

## Validation

Run npm run test:fling-control.

The test checks the tower supports, climbable steps, physical seat, launcher dimensions and bounded high-speed impulse.
