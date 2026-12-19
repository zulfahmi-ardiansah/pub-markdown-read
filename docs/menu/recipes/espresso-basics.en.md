---
title: Espresso Basics
description: Dose, grind and extraction time for one balanced espresso.
icon: flame
sidebarOrder: 1
---

Espresso is the base of almost every coffee drink at Kafe Lentera. The quality of a shot comes down to three things: the dose, the grind size and the extraction time.

![How an espresso is made: dose, grind, tamp, extract](img/espresso-flow.svg)

## Brew Ratio

The brew ratio compares the weight of ground coffee with the weight of espresso it produces. Kafe Lentera starts from a 1:2 ratio.

| No | Type | Dose | Yield | Ratio |
| :---: | :--- | ---: | ---: | :---: |
| 1 | Single | 9 g | 18 g | 1:2 |
| 2 | Double | 18 g | 36 g | 1:2 |
| 3 | Ristretto | 18 g | 27 g | 1:1.5 |

The second number of the ratio is the yield divided by the dose:

$$\text{Ratio} = \frac{\text{Yield}}{\text{Dose}} = \frac{36}{18} = 2$$

### Grind

A grind that is too fine makes the flow slow and the taste bitter. A grind that is too coarse makes the flow fast and the taste sour. Change the grinder one step at a time, then test again.

### Extraction Time

Extraction time runs from pressing the brew button until the target weight is reached. Aim for 25 to 30 seconds.

> [!NOTE]
> Write the morning dial-in in the bar book so the next shift can start from the same setting.

## Tasting the Shot

Taste one test shot every morning and every time a new bag of beans is opened. The table below shows which setting to change.

| No | Taste | Likely Cause | Fix |
| :---: | :--- | :--- | :--- |
| 1 | Sour and thin | Under-extracted | Grind one step finer |
| 2 | Bitter and dry | Over-extracted | Grind one step coarser |
| 3 | Watery | Dose too low | Check the weight of the ground coffee |
| 4 | Balanced and sweet | Setting is right | Write the setting in the bar book |

## Digital Recipe Card

Recipes are also stored in the shop's recipe app in this format.

```json
{
  "code": "ESP-02",
  "name": "Double espresso",
  "dose_g": 18,
  "yield_g": 36,
  "time_s": [25, 30],
  "temperature_c": 93
}
```

Continue to [Milk Drinks](milk-drinks.md) for the drinks built on espresso and milk.
