# Cooking Buddy: Stews, Goos & One-Pot Dishes

A browser-native cookbook, pantry and freezer tracker for big-batch, budget-friendly one-pot cooking. It's vanilla HTML/CSS/JS with no build step, it works offline, and it can be installed to your phone's home screen.

## What it does
- **Recipes**: the featured collection, *Mat's Kitchen*, plus your own recipes and edits. Search by words or nutrition ("high protein under 300"). Filter by Goo-Meter, heat, cost, allergens and an avoid list.
- **Cook mode**: one dashboard for several dishes at once, with as many timers as you need. Check ingredients off as you go, record what you actually used, swap ingredients and add notes. When you finish, it logs yield, ratings and photos, and puts portions in the freezer.
- **Cabinet**: pantry, fridge, freezer, preserved and leftovers. Shows what you can make now or with one or two more items, which meals to eat first, and lets you eat down the freezer.
- **Numbers**: nutrition calculated from the ingredients, cost per serving from your own price book, and yield measured with a ruler against your pot.
- **Batch Day**: plan several recipes together. It assigns pots, finds shared ingredients, counts containers and freezer space, and builds one shopping list.
- **Receipts**: paste a receipt or take a photo of it (read on your device). It learns each store's abbreviations.
- **Sharing**: back up, share recipes or your cabinet, and import JSON from an AI chat.
- **Accessibility**: screen reader and keyboard support, high contrast, text size, Atkinson Hyperlegible and OpenDyslexic fonts, reduced motion, larger tap targets, steps read aloud and hands-free voice commands.

## Data
- `data/recipes.json`: the featured collection (schema 2)
- `data/ingredients/`: the ingredient catalog, one file per aisle (517 items). Each item has nutrition per 100 g, densities, starter prices, aliases, swaps, allergens, how long it keeps, and its form family (e.g. garlic cloves, jarred garlic and garlic powder, with conversions)
- `data/equipment.json`: the equipment catalog
- `data/food-safety.json`: conservative defaults based on USDA guidance
- Everything a user adds is stored in IndexedDB on their own device.

## Roadmap
- **USDA data update:** replace the estimated ingredient numbers with values from USDA FoodData Central (SR Legacy CSV, to be added to the repo).
- **Push notifications:** alarms when the app is closed. Needs a small push server; on iPhone this only works when the app is added to the home screen.
- **Video picture-in-picture timer (experiment):** a floating timer on iPhone, drawn into a video.
- **Landscape cook mode:** for phones and tablets propped on the counter.
- **Builder:** an editor for the ingredient, equipment and recipe JSON files.

Nutrition and prices are estimates. This app isn't medical or dietary advice. Fonts are licensed under the SIL Open Font License 1.1.

© Better Off Published LLC (BOPware)
