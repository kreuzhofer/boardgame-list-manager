# One filter bar for the game list

Approved on 2026-12-07, based on a clickable mockup (variant B).

## Why

The event page had two ways to filter: a row of pills and "Erweiterte Filter".
On phones the pills sat in a row that had to be swiped sideways, which people may
not notice. There should be one way to filter that is easy to show and hide.

## What it does

- One bar titled "Filter" above the list, folding open in place. Closed at first
  on phones (below 768 px), open at first from there upwards.
- The bar's title line always names what is active (including the game search),
  or "Alle Spiele".
- Pills: Bringe ich mit, Spiele ich mit, Wunsch, Prototyp, Ausgeblendet. There is
  no "Alle" pill; no active filter means all games.
- Two name searches below the pills: "Wer bringt mit?" and "Wer spielt mit?".
  They filter while typing, part of a name is enough. No dropdown: events have
  around 100 people.
- All filters combine with AND, together with the game search. The number on a
  pill is how many games the list would show with it. A pill that would show none
  is disabled, unless it is active. "Ausgeblendet" switches to the hidden games.
- "Zurücksetzen" clears all filters and the game search. On phones it also closes
  the bar.
- An empty list names the active filters and offers "Zurücksetzen".

## Approaches

- **A, button with a panel from the bottom:** familiar, but feels like a popup.
- **B, bar that folds open (chosen):** part of the page, keeps the pills. Opening
  it pushes the list down.
- **C, one menu in the list title:** simplest, but only one filter at a time.

For combinations that make no sense ("Bringe ich mit" and "Wunsch"), disabling
pills by their count was chosen over special rules per pair.

## Not included

Changes to the game search, sorting, the api or the side column.

## Builder's calls

- The floating "Filter zurücksetzen" button and `AdvancedFilters` are removed.
- While a filter is active, the list header counts the games shown, not all games.
- Above the cards (below 1024 px) the header always counts just the games shown.
