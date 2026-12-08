![Mess Kit: shop, cook, store](icons/logo-lockup.png)

# Mess Kit: Shop, Cook & Store Easier

A browser-native cookbook, pantry and freezer tracker for big-batch, budget-friendly one-pot cooking. It's vanilla HTML/CSS/JS with no build step, it works offline, and it can be installed to your phone's home screen.

## What it does
- **Recipes**: the featured collection, *Mat's Kitchen*, plus your own recipes and edits. Search by words or nutrition ("high protein under 300"). Filter by Goo-Meter, heat, cost, allergens and an avoid list.
- **Cook mode**: one dashboard for several dishes at once (turn your phone sideways for a counter-friendly layout), with as many timers as you need. Check ingredients off as you go, record what you actually used, swap ingredients and add notes. When you finish, it logs yield, ratings and photos, and puts portions in the freezer.
- **Cabinet**: pantry, fridge, freezer, preserved and leftovers. Shows what you can make now or with one or two more items, which meals to eat first, and lets you eat down the freezer.
- **Wing It**: pick a few things you have. See your recipes that use all (then most) of them, or wing it with one of 18 cooking formulas (soup, chowder, stew, chili, curry, pan sauce, creamy skillet, stir-fry, fried rice, hash, pasta toss, baked pasta, grain bowl, scramble, frittata, quesadillas, sheet-pan roast, big salad). The steps fill in your ingredients, add USDA safe-temperature checks for meat, and run in cook mode. At the end it asks how much you used, so calories and your cabinet catch up, and you can keep it as a recipe.
- **Numbers**: nutrition calculated from the ingredients, cost per serving from your own price book, and yield measured with a ruler against your pot.
- **Batch Day**: plan several recipes together. It assigns pots, finds shared ingredients, counts containers and freezer space, and builds one shopping list.
- **Receipts**: paste a receipt or take a photo of it (read on your device). It learns each store's abbreviations.
- **This week**: a meal calendar that fills itself from fridge leftovers and the freezer, tracks what you ate, and totals calories and protein per day.
- **Helpers**: diet badges, a nutrition facts label, "make it lighter" copies, a fix-it guide while cooking, leftover remix ideas, a freezer scrap bag for stock, seal checks for canned jars, weigh-the-pot yield, and microwave wattage adjustments.
- **How it's going**: meals eaten, money saved compared with takeout, and food tossed.
- **Print**: a cookbook of your recipes, or freezer and jar labels.
- **Canning & pickling guide**: USDA-tested processes (soups, meat stock, dried beans, tomatoes, salsa, chile, dill pickles), fridge pickles, and fermented crock dills and sauerkraut, worked out for your elevation and canner, each linked to its source.
- **Barcodes**: scan with the camera, a photo, or typed digits. Products are looked up in USDA FoodData Central, then Open Food Facts, and remembered on the device. Open Food Facts data (© Open Food Facts contributors, ODbL) is live lookup only and is never merged into the app's own data files.
- **Import**: recipes from photos, screenshots, PDFs, websites (bookmark button or iPhone Shortcut) and pasted text. Optional AI reading with your own key for handwriting and receipts.
- **Sharing**: back up, share recipes or your cabinet, and import JSON from an AI chat.
- **Accessibility**: screen reader and keyboard support, high contrast, text size, Atkinson Hyperlegible and OpenDyslexic fonts, reduced motion, larger tap targets, steps read aloud and hands-free voice commands.

## Data
- `data/recipes.json`: the featured collection (schema 2)
- `data/preserving.json`: tested canning processes, each with its NCHFP source link
- `data/wingit.json`: Wing It formulas and the USDA safe minimum internal temperatures they check against
- `data/basics.json`: Mess Kit basics (starter recipes like Scrap-Bag Stock)
- `data/ingredients/`: the ingredient catalog, one file per aisle (517 items). Each item has nutrition per 100 g, densities, starter prices, aliases, swaps, allergens, how long it keeps, and its form family (e.g. garlic cloves, jarred garlic and garlic powder, with conversions)
- `data/equipment.json`: the equipment catalog
- `data/food-safety.json`: conservative defaults based on USDA guidance
- Everything a user adds is stored in IndexedDB on their own device.

## Roadmap

- **Seasonal & new recipes:** featured recipes and suggestions that change with the time of year ("Soup season" at the first cold snap), plus a "new this month" shelf, as a reason to come back.

- **Social (needs a server):** share recipes, browse and rate other households' recipes, maybe show off Kitchen Badges.

- **Calmer cards (maybe):** fewer chips on recipe cards — show the two that matter most, the rest on the recipe page.
- **USDA data update:** replace the estimated ingredient numbers with values from USDA FoodData Central (SR Legacy CSV, to be added to the repo).
- **Push notifications:** alarms when the app is closed. Needs a small push server; on iPhone this only works when the app is added to the home screen.
- **Video picture-in-picture timer (experiment):** a floating timer on iPhone, drawn into a video.
- **Builder:** an editor for the ingredient, equipment and recipe JSON files.
- **Name:** renamed from Cooking Buddy to Mess Kit. Get a trademark attorney's clearance search before a public launch.
- **Android recipe links:** a small Cloudflare Worker so links can be shared from Android (iPhone and computers already work).
- **Shared household sync:** keep two phones in step without an account, or with an optional one.
- **More preserving:** fermented pickles and sauerkraut, more tested canning recipes.
- **Farm Buddy link:** send harvests and preserved jars from Farm Buddy into the cabinet.

Nutrition and prices are estimates. This app isn't medical or dietary advice. Fonts are licensed under the SIL Open Font License 1.1.

© Better Off Published LLC (BOPware)
