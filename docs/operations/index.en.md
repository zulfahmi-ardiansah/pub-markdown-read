---
title: Stock and Supplies
description: How to record, check and reorder the shop's ingredients.
sidebarIcon: package
---

Keeping ingredients in stock means every item on the menu can be ordered all day. This page covers how to count stock, when to reorder and how to store it.

## Daily Count

The main ingredients are counted every night after closing. The count goes into the stock sheet and is exported as CSV.

```csv
date,item,unit,remaining,reorder_at
2026-01-15,espresso beans,kg,3.5,5
2026-01-15,fresh milk,litre,12,10
2026-01-15,pandan syrup,bottle,2,3
```

## Reorder Points

Every ingredient has a reorder point. Reorder it as soon as the remaining stock falls below that point.

| No | Item | Unit | Reorder At | Delivery |
| :---: | :--- | :--- | ---: | :--- |
| 1 | Espresso beans | kg | 5 | 2 days |
| 2 | Fresh milk | litre | 10 | 1 day |
| 3 | Pandan syrup | bottle | 3 | 3 days |
| 4 | Disposable cups | pack | 4 | 2 days |

> [!CAUTION]
> Opened milk must be thrown away after three days, even if the date on the carton has not passed.

## Storage

- Keep coffee beans in an airtight container, away from sunlight.
- Put new milk at the back of the fridge so older stock is used first.
- Label every syrup bottle with the date it was opened.

The end-of-day routine is on the [Closing the Shop](closing.md) page, and fridge cleaning is on the [Cleaning Schedule](cleaning.md).
