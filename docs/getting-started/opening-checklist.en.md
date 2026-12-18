---
title: Opening Checklist
sidebarTitle: Opening
description: The steps for opening the shop each morning, in order from the door to the till.
sidebarIcon: list-checks
sidebarOrder: 1
---

Opening starts forty-five minutes before the doors open. That is enough time to warm up the espresso machine, dial in the grinder and prepare the till before the first customer arrives.

## Opening Order

Work through these steps in order. Tick each one on the checklist that hangs next to the bar.

1. Turn on the lights and the air conditioning.
2. Turn on the espresso machine and wait until the pressure is stable.
   - The indicator light changes from orange to green.
   - This usually takes about twenty minutes.
3. Flush the group head by running hot water for a few seconds.
4. Check the stock of milk, sugar and cups.
5. Dial in the grinder with one test shot (see [Espresso Basics](../menu/recipes/espresso-basics.md#extraction-time)).
6. Open the till and count the opening float.

> [!WARNING]
> The group head and steam wand are very hot once the machine is on. Use a dry cloth and never point the steam wand at anyone.

The espresso machine is the step that most often holds up opening. From switching it on to the first good shot, it goes like this:

```mermaid
flowchart TD
    accTitle: Getting the espresso machine ready
    on[Switch the machine on] --> green{Indicator green?}
    green -- Not yet --> wait[Wait five more minutes]
    wait --> green
    green -- Yes --> flush[Flush the group head]
    flush --> shot[Pull a test shot]
    shot --> time{25 to 30 seconds?}
    time -- No --> grind[Adjust the grinder]
    grind --> shot
    time -- Yes --> ready([Ready to open])
```

## Bar Hygiene

Before the first customer arrives, make sure the bar surfaces are clean and dry.

- Wipe the bar with diluted cleaning solution.
- Change the water for the spoon and pitcher rinse.
- Empty the knock box.

> [!CAUTION]
> Never mix two cleaning liquids. Some combinations release dangerous gases.

The full routine is on the [Cleaning Schedule](../operations/cleaning.md) page.

## If Something Goes Wrong

<details>
<summary>The espresso machine does not turn on</summary>

Check the main switch behind the machine and make sure it is plugged in. If it still does not start, tell the shift lead and switch to manual brewing for the time being.

</details>

<details>
<summary>The opening float does not add up</summary>

Count it again with a colleague. Write the difference in the cash book and tell the shift lead before the shop opens.

</details>
