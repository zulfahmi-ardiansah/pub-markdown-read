---
title: Cleaning Schedule
description: What gets cleaned, how often and who is responsible.
sidebarIcon: sparkles
sidebarOrder: 1
---

Clean equipment keeps the drinks consistent and makes the machines last longer. This schedule splits cleaning into daily and weekly tasks so the work never piles up on one day.

## Daily Tasks

| No | Task | When | Who |
| :---: | :--- | :--- | :--- |
| 1 | Wipe the bar and the counter | Every hour | Baristas and cashier |
| 2 | Purge and wipe the steam wand | After every use | Barista |
| 3 | Empty the knock box | Whenever it is full | Barista |
| 4 | Clean the espresso machine | At closing | Senior barista |
| 5 | Mop the bar floor | At closing | Whole team |

## Weekly Tasks

| No | Task | Day | Who |
| :---: | :--- | :--- | :--- |
| 1 | Clean the fridges | Monday | Morning shift lead |
| 2 | Soak the portafilters and baskets | Wednesday | Senior barista |
| 3 | Deep-clean the grinder | Friday | Senior barista |
| 4 | Wash the curtains and cloths | Sunday | Evening shift lead |

## Cleaning the Espresso Machine

The cleaning cycle runs on each group head with a blind basket.

1. Put half a teaspoon of machine detergent in the blind basket.
2. Lock in the portafilter and run the automatic cleaning cycle.
3. Remove the portafilter, rinse it, then run the cycle once more without detergent.
4. Pull one test shot and throw it away.

> [!CAUTION]
> Machine detergent is corrosive. Wear gloves and store the tub away from food.

## Cleaning Log

Every finished task is logged in the shop app. A sample entry for one day:

```yaml
date: 2026-01-15
shift: evening
tasks:
  - name: clean espresso machine
    by: Rani
    done: "21:10"
  - name: mop bar floor
    by: whole team
    done: "21:25"
notes: one tub of machine detergent left
```

<details>
<summary>The machine detergent has run out</summary>

Run the cleaning cycle with hot water only for that night. Write it in the bar book and add detergent to the order list on the [Stock and Supplies](index.md) page.

</details>
