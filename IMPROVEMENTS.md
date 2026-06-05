# Considered improvements to plugin

## Plan section

- Insert plan, or better, Load plan should be an icon button on the right side, pressing it opens plan selection. 
- Better yet, let's attach plan to the targets. So, when picking the rest day/training day I can press an icon button (insert plan). If there's no plan defined for the program, button should be disabled.
- architecture wise, we can always create new plan from default template. default template might always have Breakfast in it. 


## Meal 

- When multiplying meal, don't multiply the values inside the ingredients quantity boxes, instead display "x2" or similar indicator somewhere on the right, to avoid jumping changes to the layout (like moving all inputs to the side)

- need a different display for the Planned Meal time on mobile. The card it's currently located has padding on the left, and a cool border, but it's precious horizontal space on the mobile screen. Maybe we can display title of the ingredient, with inputs, on one line, macros - on the line below, so it wouldn't wrap the ingredient title so much
- qty input and unit selections are a bit weird at the moment on mobile. Input looks like text until pressed, when pressed - has very rounded corners and it's about 3 times as tall as it needs be. Unit selection also looks like a plain-text initially, pressing it open native select dialog, but the "focused" select also gets rounded corners and borders around 3 times taller as it needs to be

## Weight

- Let's implement current weight display/log as a sidebar Obsidian "widget"

- Let's hide current widget on a mobile view, or make a smaller version of it, that just displays "Weight     89.40kg ^1.85" or "Weight     [Log]", if weight is not logged for the day. 

## Reload button

- Since it's not that much used, move it to the very bottom of the page, below the plan

## Calorie plan display

- Calories plan display should become more useful. At a glance, I need to see calory targets, consumed amount and planned amount for the day. Planned count can be displayed on our graph in a different.

### Use case 1

I open "Today" section and see that I've eaten 25% of today's target 3400-3700 calories, and plan to eat 3600. It still displays "real" calories left. 

So the tiny chart should show a band with current calories consumed, the target bands - floor/ceiling, and, with blue in contrast to orange "consumed", the plan for today.

I see there's no blue yet, means I don't have a plan for today

# Obsidian integration

- "Open Diet day" should be the command present on the mobile's command palette
- Same for Obsidian desktop - let's make diet day default for the action button click