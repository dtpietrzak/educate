#!/usr/bin/env python3
"""Builds the K-12 math skill tree: curriculum/math/shared.json, traditional.json and integrated.json.

Structure only: areas, skills, prerequisites and levels, with the Indiana and Tennessee standards
each skill comes from. Lessons for K and up are empty (the app shows them as coming soon).
The age 3 to 5 skills and their activities are kept as they are in shared.json.

Each skill sits at the earliest grade either state asks for it (the stricter of the two).
Standards: "IN" codes are Indiana's 2026 Academic Standards (in place from 2027-28); "TN" codes are
Tennessee's revised math standards (adopted 2021). See curriculum/README.md.

Run: python3 scripts/math-tree.py   (add --check to also check codes against extracted standards)
"""
import json, os, re, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "curriculum", "math")

# Areas: key -> (id, title, icon, color, summary, file, choice group)
AREAS = [
    ("num", "prek-math", "Numbers & counting", "🔢", "#3a86c8", "What numbers mean, from counting to place value and decimals.", "shared", None),
    ("shp", "prek-shapes", "Shapes & geometry", "🔺", "#2f9e8f", "Noticing how things are alike and arranged, then shapes, angles, area and space.", "shared", None),
    ("ops", "math-ops", "Operations & algebraic thinking", "➕", "#e07a2e", "Adding, subtracting, multiplying and dividing, and the patterns behind them.", "shared", None),
    ("meas", "math-meas", "Measurement & data", "📏", "#8a5cc2", "Length, time, money, volume, and reading and making graphs.", "shared", None),
    ("frac", "math-frac", "Fractions", "🍕", "#d64d6f", "Parts of a whole, from halves to dividing fractions.", "shared", None),
    ("ratio", "math-ratio", "Ratios & proportions", "⚖️", "#c7962c", "Ratios, rates, percents and proportional relationships.", "shared", None),
    ("ns", "math-ns", "The number system", "🌡️", "#4f7fd1", "Negative numbers, rational numbers and irrational numbers.", "shared", None),
    ("ee", "math-ee", "Expressions & equations", "🟰", "#3c9a5f", "Variables, exponents, and solving equations and inequalities.", "shared", None),
    ("func", "math-func", "Functions", "📈", "#b4569e", "Rules that turn one number into another, and their graphs.", "shared", None),
    ("sp", "math-sp", "Statistics & probability", "🎲", "#5c8c9a", "Asking questions with data, and how likely things are.", "shared", None),
    ("a1", "math-alg1", "Algebra I", "🔤", "#3a6ea5", "Linear, exponential and quadratic relationships.", "traditional", None),
    ("geo", "math-geometry", "Geometry", "📐", "#2f8f7a", "Proof, congruence, similarity, trigonometry, circles and solids.", "traditional", None),
    ("a2", "math-alg2", "Algebra II", "🧮", "#7a4fb0", "Polynomial, rational, exponential and logarithmic functions, statistics and probability.", "traditional", None),
    ("m1", "math-int1", "Integrated Math I", "1️⃣", "#3a6ea5", "Linear and exponential functions, transformations, coordinate geometry and data.", "integrated", None),
    ("m2", "math-int2", "Integrated Math II", "2️⃣", "#2f8f7a", "Quadratics, congruence and similarity.", "integrated", None),
    ("m3", "math-int3", "Integrated Math III", "3️⃣", "#7a4fb0", "Polynomials, rational functions, trigonometry, circles and statistics.", "integrated", None),
    ("pre", "math-precalc", "Precalculus", "🌀", "#c0504d", "Functions, trigonometry, vectors, conics and sequences.", "shared", "fourth"),
    ("calc", "math-calc", "Calculus", "∫", "#9b3b5a", "Limits, derivatives and integrals.", "shared", "fourth"),
    ("stat", "math-stats", "Statistics", "📊", "#4d8f8a", "Study design, distributions and inference.", "shared", "fourth"),
    ("qr", "math-qr", "Quantitative reasoning", "🧭", "#8c7a3c", "Numbers, money, models and data for decisions in daily life.", "shared", "fourth"),
    ("fin", "math-finite", "Finite math", "🕸️", "#6a6a9c", "Sets, matrices, networks, optimization and probability.", "shared", "fourth"),
]
CHOICE_TITLE = {"fourth": "4th-year course"}

# One line per skill: short id | icon | title | prerequisites | Indiana codes | Tennessee codes
# Headings: "# <area key> <level>". Prerequisites are short ids, or full ids such as prek-math-count20.
TREE = r"""
# num k
k-count100|💯|Counts to 100 by ones and tens|prek-math-count20|K.NS.1|K.CC.A.1
k-countfrom|➡️|Counts on from any number|k-count100|K.NS.1|K.CC.A.2
k-write20|✏️|Writes numerals 0 to 20|prek-math-numerals10|K.NS.2|K.CC.A.3
k-cardinal|🧺|The last number counted tells how many|prek-math-count10obj|K.NS.3|K.CC.B.5
k-count20obj|🐞|Counts out up to 20 things|k-cardinal|K.NS.4 K.NS.5|K.CC.B.6
k-compare|🐊|Compares groups and numerals to 10|prek-math-compare k-cardinal|K.NS.6|K.CC.C.7 K.CC.C.8
k-teens|🔟|Teen numbers are ten and some ones|k-count20obj|K.NS.7|K.NBT.A.1
# ops k
k-addsub|🚌|Acts out adding and taking away|prek-math-addaway|K.CA.1|K.OA.A.1
k-wordprob|🧸|Story problems within 10|k-addsub|K.CA.2|K.OA.A.2
k-decompose|✂️|Breaks numbers to 10 into two parts|k-addsub|K.CA.3|K.OA.A.3
k-make10|🤝|Finds the number that makes 10|k-decompose|K.CA.3|K.OA.A.4
k-fluent10|⚡|Adds and subtracts within 10 quickly|k-decompose||K.OA.A.5
# meas k
k-attributes|📏|Names what can be measured|prek-shapes-longer|K.M.1|K.MD.A.1
k-comparemeasure|🐘|Compares which is longer or heavier|k-attributes|K.M.1|K.MD.A.2
k-coins|🪙|Names penny, nickel, dime and quarter|||K.MD.B.3
k-timewords|🌅|Uses morning, today, yesterday and tomorrow||K.M.2|
k-sortcount|🗂️|Sorts things and counts each group|prek-shapes-sort2 k-count20obj|K.DA.1|K.MD.C.4
# shp k
k-patterns|🔁|Finds and extends number and shape patterns|prek-shapes-pattern2|K.CA.4|
k-position|📍|Uses above, below, beside and behind|prek-shapes-shapes5|K.G.1|K.G.A.1
k-name2d3d|🔷|Names flat and solid shapes|prek-shapes-shapes5|K.G.1|K.G.A.2 K.G.A.3
k-compareshapes|🔍|Compares shapes by sides and corners|k-name2d3d|K.G.1|K.G.B.4
k-buildshapes|🧱|Builds and draws shapes|k-name2d3d||K.G.B.5
k-composeshapes|🧩|Puts shapes together to make new ones|k-buildshapes prek-shapes-puzzle||K.G.B.6
# num g1
g1-count120|🔢|Counts, reads and writes to 120|k-count100 k-write20|1.NS.1|1.NBT.A.1
g1-skip|🦘|Counts by 2s, 5s and 10s|g1-count120|1.NS.1|1.NBT.A
g1-ordinal|🥇|Uses ordinal numbers, first to tenth|k-count20obj|1.NS.3|
g1-tensones|🧮|Tens and ones in two-digit numbers|k-teens|1.NS.2|1.NBT.B.3
g1-compare2|🐊|Compares two-digit numbers with <, = and >|g1-tensones k-compare|1.NS.4|1.NBT.B.4
g1-tenmore|🔟|Finds 10 more and 10 less in their head|g1-tensones|1.NS.1|1.NBT.C
g1-add100|💯|Adds within 100 with tens and ones|g1-tensones g1-addsub20|1.CA.1|1.NBT.C
# ops g1
g1-addsub20|➕|Adds and subtracts within 20|k-fluent10 k-make10|1.CA.1|1.OA.C
g1-wordprob|📖|Story problems within 20|k-wordprob g1-addsub20|1.CA.2|1.OA.A
g1-wordprob100|📚|Story problems within 100|g1-wordprob g1-add100|1.CA.2|2.OA.A.1
g1-properties|🔄|Uses turn-around and grouping facts|g1-addsub20||1.OA.B
g1-equalsign|🟰|Knows what the equal sign means|g1-addsub20|1.CA.3|1.OA.D
g1-patterns|🔁|Makes and explains patterns|k-patterns|1.CA.4|
# meas g1
g1-length|📏|Orders and measures length with units|k-comparemeasure|1.M.1|1.MD.A
g1-time|🕐|Tells time to the hour and half hour|k-timewords|1.M.2|1.MD.B
g1-coins|🪙|Knows what each coin is worth|k-coins|1.M.3|
g1-data|📊|Sorts data into groups and reads it|k-sortcount|1.DA.1|1.MD.C
# shp g1
g1-attributes|🔺|Tells what makes a shape that shape|k-compareshapes|1.G.1|1.G.A.1
g1-compose|🧩|Builds new shapes from shapes|k-composeshapes|1.G.2|1.G.A.2
g1-halves|🍕|Splits shapes into halves and fourths|g1-compose|1.G.3|1.G.A.3
# num g2
g2-hundreds|💯|Hundreds, tens and ones|g1-tensones|2.NS.5|2.NBT.A.1
g2-count1000|🔢|Counts to 1,000 and skip counts by 5s, 10s and 100s|g1-skip|2.NS.1|2.NBT.A.2
g2-expanded|✍️|Reads and writes numbers in expanded form|g2-hundreds|2.NS.2|2.NBT.A.3
g2-compare3|🐊|Compares three-digit numbers|g2-hundreds g1-compare2|2.NS.4|2.NBT.A.4
g2-numberline|📏|Places numbers on a number line|g2-hundreds|2.NS.6|2.MD.B
g2-evenodd|⚫|Even and odd numbers|g1-skip|2.NS.3|2.OA.C.3
# ops g2
g2-fluent30|⚡|Adds and subtracts within 30 in their head|g1-addsub20||2.OA.B.2
g2-add100|➕|Adds and subtracts within 100|g1-add100 g2-fluent30|2.CA.2|2.NBT.B.5
g2-add1000|🏗️|Adds and subtracts within 1,000|g2-add100 g2-hundreds|2.CA.4|2.NBT.B
g2-wordprob|📖|One- and two-step story problems within 100|g1-wordprob100 g2-add100|2.CA.1|2.OA.A.1
g2-arrays|🟦|Arrays and repeated addition|g2-evenodd|2.CA.3|2.OA.C.4
g2-patterns|🔁|Patterns in addition and hundreds charts|g1-patterns||2.OA.D.5
# meas g2
g2-measure|📐|Measures in inches, feet, centimeters and meters|g1-length|2.M.1 2.M.2|2.MD.A.1
g2-estimate|🤔|Estimates and compares lengths|g2-measure|2.M.2|2.MD.A
g2-time5|⏰|Tells time to 5 minutes, with a.m. and p.m.|g1-time|2.M.3|2.MD.C.7
g2-calendar|📅|Days, weeks, months and years|g1-time|2.M.4|
g2-money|💵|Counts coins and bills|g1-coins|2.M.5|2.MD.C.8
g2-graphs|📊|Picture graphs, bar graphs and line plots|g1-data|2.DA.1|2.MD.D
# shp g2
g2-shapes|⬟|Names shapes by sides and angles|g1-attributes|2.G.1|2.G.A.1
g2-solids|🧊|Describes cubes, prisms, cones and cylinders|g2-shapes|2.G.2|
g2-partition|🔲|Splits rectangles into equal squares|g1-halves|2.G.3|2.G.A.2
g2-thirds|🥧|Halves, thirds and fourths of shapes|g1-halves|2.G.4|2.G.A.3
# num g3
g3-round|🎯|Rounds to the nearest 10, 100 or 1,000|g2-numberline|3.NS.6|3.NBT.A.1
g3-compare100k|🔢|Reads, writes and compares numbers to 100,000|g2-compare3|3.NS.1|4.NBT.A.2
g3-add1000|➕|Adds and subtracts within 1,000 fluently|g2-add1000|3.CA.1|3.NBT.A.2
g3-mult10|✖️|Multiplies by multiples of 10|g3-multfacts||3.NBT.A.3
# ops g3
g3-meaningmult|🟦|What multiplying and dividing mean|g2-arrays|3.CA.3 3.CA.4|3.OA.A.1 3.OA.A.2
g3-multwords|📖|Multiplication and division story problems|g3-meaningmult|3.CA.7|3.OA.A.3
g3-unknown|❓|Finds the missing number in a fact|g3-meaningmult||3.OA.A.4
g3-properties|🔄|Uses properties to multiply|g3-meaningmult g1-properties|3.CA.5|3.OA.B
g3-multfacts|⚡|Knows multiplication facts to 10 × 10|g3-properties|3.CA.6|3.OA.C.7
g3-twostep|🪜|Two-step story problems|g3-multwords g3-add1000|3.CA.2|3.OA.D.8
g3-patterns|🔁|Patterns in the times table|g3-multfacts g2-patterns|3.CA.8|3.OA.D.9
# frac g3
g3-unitfrac|🍕|Unit fractions such as 1/4|g2-thirds|3.NS.2 3.NS.3|3.NF.A.1
g3-fracline|📏|Fractions on a number line|g3-unitfrac g2-numberline|3.NS.3|3.NF.A.2
g3-equivfrac|🟰|Equal fractions, and comparing fractions|g3-fracline|3.NS.4 3.NS.5|3.NF.A.3
# meas g3
g3-time|⏱️|Time to the minute, and elapsed time|g2-time5|3.M.3|3.MD.A
g3-money|💲|Money problems with dollars and cents|g2-money|3.M.4|3.MD.A
g3-mass|⚖️|Liquid volume, mass and temperature|g2-measure|3.M.1 3.M.2|
g3-graphs|📊|Scaled picture and bar graphs|g2-graphs|3.DA.1|3.MD.B.3
g3-lineplot|📏|Line plots with halves and fourths|g3-graphs g3-unitfrac|3.DA.1|3.MD.B.4
g3-area|🟩|Area by counting squares and by multiplying|g2-partition g3-meaningmult|3.M.5|3.MD.C
g3-perimeter|⬜|Perimeter|g3-area|3.M.5 3.M.6|3.MD.D.8
# shp g3
g3-quads|🔷|Sorts quadrilaterals: rhombuses, rectangles and squares|g2-shapes|3.G.1|3.G.A.1
g3-partarea|🍫|Splits shapes into parts with equal area|g2-partition g3-unitfrac||3.G.A
# num g4
g4-placevalue|🔢|Each place is ten times the one to its right|g3-compare100k|4.NS.1|4.NBT.A.1
g4-million|🏙️|Reads, writes and compares numbers to 1,000,000|g4-placevalue|4.NS.1|4.NBT.A.2
g4-round|🎯|Rounds multi-digit numbers|g3-round g4-million|4.NS.7|4.NBT.A.3
g4-addsub|➕|Adds and subtracts with the standard method|g3-add1000|4.CA.1|4.NBT.B.4
g4-multiply|✖️|Multiplies up to 4 digits by 1, and 2 digits by 2|g3-multfacts g3-mult10|4.CA.3|4.NBT.B.5
g4-divide|➗|Divides up to 4 digits by 1 digit|g4-multiply|4.CA.2|4.NBT.B.6
# ops g4
g4-multcompare|🔍|Multiplying as comparing: 3 times as many|g3-multwords|4.CA.5|4.OA.A
g4-multistep|🪜|Multi-step story problems with remainders|g3-twostep g4-divide|4.CA.2|4.OA.A
g4-factors|🧩|Factors, multiples, primes and composites|g3-multfacts|4.CA.4|4.OA.B.4
g4-patterns|🔁|Patterns that follow a rule|g3-patterns|4.CA.10|4.OA.C.5
# frac g4
g4-equiv|🟰|Equivalent fractions|g3-equivfrac|4.NS.3|4.NF.A.1
g4-comparefrac|⚖️|Compares fractions with different denominators|g4-equiv|4.NS.4|4.NF.A.2
g4-addfrac|➕|Adds and subtracts fractions and mixed numbers with like denominators|g4-equiv|4.CA.6 4.CA.7 4.CA.8|4.NF.B.3
g4-multfrac|✖️|Multiplies a fraction by a whole number|g4-addfrac g3-meaningmult|4.CA.9|4.NF.B.4
g4-decimals|💲|Tenths and hundredths as decimals|g4-equiv|4.NS.5 4.NS.6|4.NF.C
# meas g4
g4-units|📐|Sizes of units, and converting larger to smaller|g3-mass|4.M.2 4.M.3|4.MD.A.1
g4-measurewords|📖|Measurement story problems|g4-units g4-addfrac|4.M.2|4.MD.A.2
g4-areaperim|🟩|Area and perimeter formulas for rectangles|g3-perimeter|4.M.4|4.MD.A.3
g4-lineplot|📏|Line plots with fractions|g3-lineplot|4.DA.1 4.DA.2|4.MD.B.4
g4-angles|📐|Measures and draws angles|g4-lines|4.G.1 4.M.1|4.MD.C
# shp g4
g4-lines|📍|Points, lines, rays, and parallel and perpendicular lines|g3-quads|4.G.2|4.G.A.1
g4-classify|🔺|Sorts shapes by their lines and angles|g4-lines|4.G.3|4.G.A.2
g4-symmetry|🦋|Lines of symmetry|g4-classify||4.G.A.3
# num g5
g5-placevalue|🔢|Place value to thousandths|g4-placevalue g4-decimals|5.NS.1|5.NBT.A.1 5.NBT.A.3
g5-powers10|🔟|Powers of 10 and moving the decimal point|g5-placevalue|5.NS.3|5.NBT.A.2
g5-rounddec|🎯|Rounds decimals|g5-placevalue g4-round|5.NS.1|5.NBT.A.4
g5-multiply|✖️|Multiplies multi-digit numbers fluently|g4-multiply|5.CA.3|5.NBT.B.5
g5-divide|➗|Divides by two-digit numbers|g4-divide g5-multiply|5.CA.2|5.NBT.B.6
g5-decops|💲|Adds, subtracts, multiplies and divides decimals|g5-placevalue g5-divide|5.CA.9|5.NBT.B.7
# ops g5
g5-expressions|🧮|Writes and works out expressions with parentheses|g4-multistep|5.CA.11|5.OA.A
g5-patterns|📈|Two patterns from two rules, compared|g4-patterns||5.OA.B.3
# frac g5
g5-addfrac|➕|Adds and subtracts fractions with unlike denominators|g4-addfrac|5.CA.4|5.NF.A
g5-fracdiv|➗|A fraction is a division|g5-addfrac|5.NS.4|5.NF.B.3
g5-multfrac|✖️|Multiplies fractions and mixed numbers|g4-multfrac|5.CA.5 5.CA.6 5.CA.7|5.NF.B.4 5.NF.B.5 5.NF.B.6
g5-divfrac|➗|Divides unit fractions and whole numbers|g5-multfrac|5.CA.8|5.NF.B.7
# meas g5
g5-convert|🔁|Converts units within a system|g4-units|5.M.1|5.MD.A.1
g5-lineplot|📏|Line plots with fraction data|g4-lineplot|5.DA.1|5.MD.B.2
g5-center|📊|Mean, median, mode and range|g5-lineplot|5.DA.2|6.SP.B.5
g5-volume|🧊|Volume with unit cubes|g4-areaperim|5.M.4|5.MD.C.3 5.MD.C.4
g5-volumeform|📦|Volume formulas, and adding volumes|g5-volume g5-multiply|5.M.5|5.MD.C.5
# shp g5
g5-coords|📍|Graphs points on a coordinate grid|g4-lines|5.CA.12|5.G.A
g5-hierarchy|🔷|Classifies shapes in a hierarchy|g4-classify|5.G.1|5.G.B.3
# ratio g6
g6-ratio|⚖️|What a ratio is|g5-multfrac|6.RP.2|6.RP.A.1
g6-unitrate|🚗|Unit rates|g6-ratio|6.RP.4|6.RP.A.2
g6-ratiotables|📋|Ratio tables, double number lines and graphs|g6-ratio|6.RP.3 6.RP.5|6.RP.A.3
g6-percent|💯|Percents as rates per 100|g6-ratiotables|6.RP.1|6.RP.A.3
g6-unitconvert|🔁|Converts units with ratios|g6-ratiotables g5-convert|6.GM.1|6.RP.A.3
# ns g6
g6-divfrac|➗|Divides fractions by fractions|g5-divfrac|6.NS.4|6.NS.A.1
g6-fluent|⚡|Long division and decimal fluency|g5-divide g5-decops|6.NS.4|6.NS.B
g6-gcf|🧩|Greatest common factor and least common multiple|g4-factors||6.NS.B.4
g6-negatives|🌡️|Positive and negative numbers|g5-coords|6.NS.1|6.NS.C.5 6.NS.C.6
g6-absvalue|📏|Ordering rational numbers, and absolute value|g6-negatives|6.NS.2 6.NS.3|6.NS.C.7
g6-coordplane|📍|All four quadrants, and distances|g6-negatives g5-coords|6.AF.5|6.NS.C.8
# ee g6
g6-exponents|²|Whole-number exponents|g5-expressions|6.NS.8|6.EE.A.1
g6-variables|🔤|Expressions with variables|g5-expressions|6.AF.1|6.EE.A.2
g6-equivexpr|🔄|Equivalent expressions and the distributive property|g6-variables|6.NS.5 6.NS.6 6.NS.7|6.EE.A.3 6.EE.A.4
g6-solve|⚖️|One-step equations|g6-variables|6.AF.2 6.AF.3|6.EE.B.5 6.EE.B.7
g6-inequal|↔️|Writes and graphs inequalities|g6-solve|6.AF.4|6.EE.B.8
g6-depvar|📈|Dependent and independent variables|g6-solve g6-ratiotables||6.EE.C.9
# shp g6
g6-area|🔺|Area of triangles and other polygons|g4-areaperim|6.GM.3|6.G.A.1
g6-volfrac|📦|Volume with fractional edges|g5-volumeform|6.GM.4|6.G.A.2
g6-gridpolygons|📍|Polygons on the coordinate plane|g6-coordplane||6.G.A.3
g6-nets|🧊|Nets and surface area|g6-area|6.GM.2|6.G.A.4
# sp g6
g6-statq|❓|Statistical questions and variability|g5-center|6.DS.2|6.SP.A.1 6.SP.A.2
g6-center|📊|Center and spread of data|g6-statq|6.DS.3|6.SP.A.3
g6-displays|📈|Dot plots, histograms and box plots|g6-statq|6.DS.1|6.SP.B.4
g6-summarize|📝|Describes a data set in context|g6-displays g6-center|6.DS.1|6.SP.B.5
# ratio g7
g7-unitratefrac|🚲|Unit rates with fractions|g6-unitrate|7.RP.1|7.RP.A.1
g7-proportional|📈|Proportional relationships and the constant of proportionality|g6-depvar g6-ratiotables|7.RP.1 7.RP.3 7.AF.5 7.AF.6|7.RP.A.2
g7-percentprob|🏷️|Percent problems: tax, tips, discounts and interest|g6-percent|7.RP.2|7.RP.A.3
# ns g7
g7-addint|➕|Adds and subtracts rational numbers|g6-absvalue|7.NS.1 7.NS.2|7.NS.A.1
g7-multint|✖️|Multiplies and divides rational numbers|g7-addint|7.NS.3 7.NS.4|7.NS.A.2
g7-rational|⚡|Computes fluently with rational numbers|g7-multint|7.NS.7|7.NS.A.3
g7-primefactor|🌳|Prime factorization|g6-gcf|7.NS.5|
g7-sqrt|√|Square roots of perfect squares|g6-exponents|7.NS.6|8.EE.A.2
# ee g7
g7-linearexpr|🔄|Adds, factors and expands linear expressions|g6-equivexpr g7-rational|7.AF.1|7.EE.A
g7-multistep|🪜|Multi-step problems with rational numbers|g7-rational|7.AF.2|7.EE.B.3
g7-equations|⚖️|Two-step equations|g6-solve g7-linearexpr|7.AF.3 7.AF.4|7.EE.B.4
g7-inequal|↔️|Two-step inequalities|g7-equations g6-inequal|7.AF.4|7.EE.B.4
# shp g7
g7-scale|🗺️|Scale drawings|g7-proportional|7.GM.1|7.G.A.1
g7-construct|✏️|Draws shapes with given conditions|g4-angles||7.G.A.2
g7-circles|⭕|Area and circumference of circles|g6-area|7.GM.2|7.G.B
g7-angles|📐|Supplementary, complementary, vertical and adjacent angles|g7-construct||7.G.B
g7-surface|🧊|Area, volume and surface area problems|g6-nets g6-volfrac|7.GM.3|7.G.B
# sp g7
g7-sampling|🎯|Random samples and inferences|g6-statq|7.DSP.1|7.SP.A
g7-compare|⚖️|Compares two groups of data|g6-summarize|7.DSP.2 7.DSP.3|7.SP.B
g7-probability|🎲|Probability of simple events|g6-ratio|7.DSP.4|7.SP.C
g7-models|🧪|Probability models and experiments|g7-probability|7.DSP.5|7.SP.C
g7-summarize|📝|Summarizes data in context|g7-compare||7.SP.D.8
# ns g8
g8-irrational|∞|Irrational numbers, and estimating them|g7-sqrt g7-rational|8.NS.1 8.NS.2|8.NS.A
# ee g8
g8-exponents|²|Rules for integer exponents|g6-exponents|8.NS.3|8.EE.A.1
g8-roots|√|Square roots and cube roots|g7-sqrt|8.AF.9|8.EE.A.2
g8-scinot|🔬|Scientific notation|g8-exponents|8.NS.4|8.EE.A.3 8.EE.A.4
g8-slope|📈|Slope, and graphs of proportional relationships|g7-proportional|8.AF.6|8.EE.B
g8-linear|⚖️|Linear equations with variables on both sides|g7-equations|8.AF.1 8.AF.2|8.EE.C.7
g8-systems|✖️|Systems of two linear equations|g8-linear g8-slope||8.EE.C.8
# func g8
g8-function|🔁|What a function is|g6-depvar|8.AF.3|8.F.A.1
g8-comparefunc|🔍|Compares functions in tables, graphs and words|g8-function|8.AF.5|8.F.A.2
g8-linearfunc|📈|Linear and nonlinear functions|g8-function g8-slope|8.AF.7|8.F.A.3
g8-model|🧪|Models with linear functions|g8-linearfunc|8.AF.6 8.AF.8|8.F.B.4
g8-describegraph|〰️|Describes graphs: increasing, decreasing, steady|g8-function|8.AF.4|8.F.B.5
# shp g8
g8-transform|🔄|Translations, rotations, reflections and dilations|g7-scale|8.GM.1|8.G.A.1
g8-congruent|🟰|Congruence and similarity through transformations|g8-transform||8.G.A.2
g8-pythag|📐|The Pythagorean theorem|g8-roots g7-angles|8.GM.3|8.G.B
g8-distance|📏|Distance between points on a grid|g8-pythag|8.GM.3|8.G.B
g8-volume|🍦|Volume of cones, cylinders and spheres|g7-circles g7-surface|8.GM.2|8.G.C.6
g8-surface|🌐|Surface area of pyramids and spheres|g8-volume|8.GM.2|
# sp g8
g8-scatter|📉|Scatter plots and association|g7-compare|8.DSP.1|8.SP.A.1
g8-trendline|📈|Lines of best fit, and predicting|g8-scatter g8-slope|8.DSP.2|8.SP.A
g8-compound|🎲|Probability of compound events|g7-models|8.DSP.3 8.DSP.4 8.DSP.5|8.SP.B.4
# a1 g9
a1-units|📏|Units and quantities in models|g8-model|AI.L.4|A1.N.Q.A.1
a1-radicals|√|Simplifies square roots|g8-irrational|AI.NF.1|
a1-expressions|🔍|Reads the parts of an expression|g8-linear|AI.NF.2|A1.A.SSE.A.1
a1-polynomials|➕|Adds, subtracts and multiplies polynomials|a1-expressions g8-exponents|AI.NF.2|A1.A.APR.A.1
a1-create|✍️|Writes equations and inequalities to model|a1-expressions|AI.L.1|A1.A.CED.A
a1-solvelinear|⚖️|Linear and absolute value equations and inequalities|a1-create|AI.L.1|A1.A.REI.A.1 A1.A.REI.B.2
a1-literal|🔤|Rearranges formulas for one variable|a1-solvelinear|AI.L.4|A1.A.CED.A.4
a1-systems|✖️|Systems of linear equations and inequalities|g8-systems a1-solvelinear|AI.SEI.1 AI.SEI.2|A1.A.REI.C.4 A1.A.REI.D
a1-functions|🔁|Function notation, domain and range|g8-function|AI.NF.3 AI.NF.4|A1.F.IF.A
a1-keyfeatures|📈|Key features of graphs and rate of change|a1-functions|AI.NF.5|A1.F.IF.B
a1-linegraphs|📉|Writes and graphs equations of lines|a1-keyfeatures g8-slope|AI.L.2 AI.L.3|A1.F.IF.C
a1-sequences|🔢|Arithmetic and geometric sequences|a1-functions||A1.F.BF.A.1
a1-transform|↔️|Shifts and stretches of graphs|a1-keyfeatures||A1.F.BF.B.2
a1-linexp|🚀|Linear and exponential growth|a1-functions|AI.QE.1 AI.QE.2|A1.F.LE.A A1.F.LE.B
a1-factor|🧩|Factors quadratic expressions|a1-polynomials|AI.QE.3|A1.A.REI.B.3
a1-quadratics|🎢|Solves quadratic equations|a1-factor a1-radicals|AI.QE.3 AI.QE.4|A1.A.REI.B.3
a1-quadgraph|〰️|Graphs quadratics: vertex, zeros and intercepts|a1-quadratics a1-keyfeatures|AI.QE.5 AI.QE.6|A1.F.IF.C
a1-data|📊|Compares data sets by center and spread|g7-compare|AI.DS.1 AI.DS.2|A1.S.ID.A
a1-twoway|🗃️|Two-way frequency tables|a1-data|AI.DS.4|A1.S.ID.B.4
a1-fit|📈|Fits lines to data, and correlation|g8-trendline a1-linegraphs|AI.DS.3|A1.S.ID.C
# geo g10
geo-logic|🧠|Definitions, logic and if-then statements|a1-solvelinear|G.GF.1 G.GF.2|G.CO.A.1
geo-proofs|📝|Writes geometric proofs|geo-logic|G.GF.3|G.CO.C
geo-lines|📐|Parallel lines, transversals and angle proofs|geo-proofs g7-angles|G.GF.4|G.CO.C
geo-constructions|✏️|Constructions with compass and straightedge|geo-lines|G.GF.5 G.GF.6|G.CO.D
geo-transform|🔄|Transformations as functions|g8-congruent|G.TS.1 G.TS.2|G.CO.A
geo-congruence|🟰|Triangle congruence: SSS, SAS and ASA|geo-transform geo-proofs|G.T.2|G.CO.B
geo-triangles|🔺|Triangle theorems|geo-congruence|G.T.1|G.CO.C
geo-similar|🔍|Dilations and similar triangles|geo-congruence g7-scale|G.T.3 G.T.4|G.SRT.A G.SRT.B
geo-trig|📐|Right-triangle trigonometry|geo-similar g8-pythag|G.T.5 G.T.6 G.T.7|G.SRT.C
geo-quads|🔷|Properties of quadrilaterals|geo-triangles|G.QP.1 G.QP.2|
geo-polygons|⬡|Angles and areas of polygons|geo-quads|G.QP.3 G.QP.4|
geo-circles|⭕|Angles, arcs and chords in circles|geo-triangles g7-circles|G.CI.1|G.C.A.1
geo-arcs|🍕|Arc length, sector area and equations of circles|geo-circles a1-quadgraph|G.CI.2 G.CI.3|G.GPE.A
geo-coordproof|📍|Proofs with coordinates|g8-distance a1-linegraphs||G.GPE.A
geo-solids|🧊|Volume and surface area of solids|g8-surface|G.TS.3 G.TS.4|G.GMD.A
geo-modeling|🏗️|Modeling with shapes|geo-solids geo-trig||G.MG.A.1 G.N.Q.A.1
geo-probability|🎲|Sets and conditional probability|g8-compound||G.S.CP.A G.S.CP.B G.S.CP.C
# a2 g11
a2-exponents|²|Rational exponents and radicals|a1-radicals|AII.ASE.1|A2.N.RN.A.1
a2-matrices|🔢|Matrices for data and systems|a1-systems||A2.N.M.A
a2-polynomials|🧩|Zeros of polynomials and the Factor Theorem|a1-factor|AII.MAA.1|A2.A.APR.A
a2-rational|➗|Rational expressions and equations|a2-polynomials|AII.ASE.1 AII.ASE.2|A2.A.REI.A
a2-radicaleq|√|Radical equations|a2-exponents|AII.ASE.2|A2.A.REI.A
a2-systems|✖️|Systems in three variables, and nonlinear systems|a1-systems a2-matrices|AII.ASE.3 AII.MAA.2|A2.A.REI.B
a2-functions|📈|Graphs of polynomial, radical and piecewise functions|a1-quadgraph a2-polynomials|AII.FF.1|A2.F.IF.A A2.F.IF.B
a2-inverse|🔁|Inverse functions|a2-functions|AII.FF.2|A2.F.BF.A
a2-transform|↔️|Transforms functions|a1-transform a2-functions|AII.FF.5|A2.F.BF.B
a2-exponential|🚀|Exponential models|a1-linexp|AII.FF.3 AII.FF.4|A2.F.LE.A
a2-logs|🪵|Logarithms, and solving exponential equations|a2-exponential a2-inverse|AII.ASE.4|A2.F.LE.A
a2-modeling|🧪|Picks a function to model data|a2-exponential|AII.MFD.1 AII.MFD.2 AII.MFD.3|A2.S.ID.B.4
a2-normal|🔔|Normal distributions and spread|a1-data|AII.MDS.1|A2.S.ID.A
a2-inference|🎯|Surveys, experiments and inference|a2-normal|AII.MDS.1|A2.S.IC.A
a2-counting|🔀|Permutations and combinations|geo-probability|AII.MQ.1 AII.MQ.2|A2.S.CP.B
a2-conditional|🎲|Independence and conditional probability|a2-counting|AII.MDS.2 AII.MDS.3|A2.S.CP.A A2.S.CP.C
# m1 g9
m1-units|📏|Units and quantities in models|g8-model||M1.N.Q.A.1
m1-matrices|🔢|Matrices to organize data|g8-systems||M1.N.M.A
m1-expressions|🔍|Reads the parts of an expression|g8-linear||M1.A.SSE.A.1
m1-create|✍️|Writes equations and inequalities to model|m1-expressions||M1.A.CED.A
m1-solvelinear|⚖️|Linear and absolute value equations and inequalities|m1-create||M1.A.REI.A.1 M1.A.REI.B.2
m1-systems|✖️|Systems of linear equations and inequalities|g8-systems m1-solvelinear||M1.A.REI.C.3 M1.A.REI.D
m1-functions|🔁|Function notation, domain and range|g8-function||M1.F.IF.A
m1-keyfeatures|📈|Key features of graphs, and comparing functions|m1-functions||M1.F.IF.B M1.F.IF.C
m1-sequences|🔢|Builds functions and sequences|m1-functions||M1.F.BF.A
m1-linexp|🚀|Linear and exponential growth|m1-functions||M1.F.LE.A M1.F.LE.B
m1-transform|🔄|Rigid transformations|g8-congruent||M1.G.CO.A M1.G.CO.B
m1-constructions|✏️|Constructions with compass and straightedge|m1-transform||M1.G.CO.C
m1-coordgeo|📍|Coordinates for slopes, perimeter and area|g8-distance m1-keyfeatures||M1.G.GPE.A
m1-data|📊|Data with two variables|g8-scatter||M1.S.ID.A.1
m1-fit|📈|Rate of change, intercept and correlation in data|m1-data m1-keyfeatures||M1.S.ID.B
# m2 g10
m2-exponents|²|Rational exponents|m1-expressions g8-irrational||M2.N.RN.A.1
m2-polynomials|➕|Adds, subtracts and multiplies polynomials|m1-expressions g8-exponents||M2.A.APR.A.1
m2-factor|🧩|Factors, and the Factor Theorem|m2-polynomials||M2.A.APR.B.2
m2-quadratics|🎢|Writes and solves quadratic equations|m2-factor m2-exponents||M2.A.SSE.A.1 M2.A.CED.A M2.A.REI.A.1 M2.A.REI.B
m2-nonlinsys|✖️|A line and a quadratic together|m2-quadratics m1-systems||M2.A.REI.C.4 M2.A.REI.D.5
m2-functions|🔁|Function notation and key features|m1-keyfeatures||M2.F.IF.A M2.F.IF.B
m2-graphs|〰️|Graphs quadratic, square root and piecewise functions|m2-functions m2-quadratics||M2.F.IF.C
m2-transform|↔️|Builds and transforms functions|m2-graphs||M2.F.BF.A M2.F.BF.B
m2-congruence|🔄|Transformations and congruence|m1-transform||M2.G.CO.A M2.G.CO.B
m2-theorems|🔺|Theorems about lines, angles and triangles|m2-congruence||M2.G.CO.C
m2-similar|🔍|Dilations and similarity|m2-theorems g7-scale||M2.G.SRT.A M2.G.SRT.B
m2-data|📊|Fits functions to data|m1-fit m2-graphs||M2.S.ID.A.1 M2.N.Q.A.1
# m3 g11
m3-polynomials|🧩|Zeros of polynomials and the Factor Theorem|m2-factor||M3.A.APR.A
m3-equations|✍️|Writes polynomial, rational and exponential equations|m3-polynomials||M3.A.SSE.A.1 M3.A.CED.A M3.N.Q.A.1
m3-solve|⚖️|Rational and radical equations|m3-equations||M3.A.REI.A
m3-functions|📈|Graphs and key features of functions|m2-graphs m3-polynomials||M3.F.IF.A M3.F.IF.B M3.F.IF.C
m3-build|🔁|Builds functions, and inverses|m3-functions m2-transform||M3.F.BF.A
m3-exponential|🚀|Exponential models and logarithms|m1-linexp m3-build||M3.F.LE.A
m3-circles|⭕|Circles and proportional relationships|m2-similar g7-circles||M3.G.C.A.1
m3-trig|📐|Right-triangle trigonometry|m2-similar g8-pythag||M3.G.SRT.A
m3-solids|🧊|Volume formulas and modeling with shapes|g8-surface||M3.G.GMD.A M3.G.MG.A.1
m3-normal|🔔|Center, spread and the normal distribution|m1-data||M3.S.ID.A M3.S.ID.B
m3-inference|🎯|Surveys, experiments and inference|m3-normal||M3.S.IC.A
m3-probability|🎲|Sets, counting and conditional probability|g8-compound||M3.S.CP.A M3.S.CP.B M3.S.CP.C M3.S.CP.D
# pre g12
pre-functions|📈|Function families, composition and inverses|a2-inverse m3-build|PC.F.1-5|P.F.IF.A P.F.BF.A
pre-polyrational|➗|Polynomial and rational functions|a2-rational m3-solve|PC.QPR.1 PC.QPR.4-6|
pre-complex|🌀|Complex numbers|pre-polyrational|PC.QPR.2|P.N.CN.A P.N.CN.B
pre-logs|🪵|Exponential and logarithmic functions|a2-logs m3-exponential|PC.EL.1 PC.EL.2|P.N.NE.A
pre-sequences|🔢|Sequences, series and sigma notation|pre-functions|PC.SS.1-4|P.A.S.A
pre-conics|🥚|Conic sections|pre-functions|PC.QPR.3 PC.CO.1-3|P.A.C.A
pre-matrices|🔢|Matrices and systems of equations|a2-systems m1-matrices||P.A.REI.A
pre-unitcircle|⭕|Radians and the unit circle|geo-trig m3-trig|TR.UC.1 TR.UC.2|P.F.TF.A
pre-trigfuncs|〰️|Graphs of trigonometric functions|pre-unitcircle pre-functions|TR.PF.1-5|P.F.GT.A
pre-triangles|🔺|Law of Sines and Law of Cosines|pre-unitcircle|TR.T.1-5|P.G.AT.A
pre-identities|🧠|Trigonometric identities|pre-trigfuncs|TR.ID.1-4|P.G.TI.A
pre-polar|🌀|Polar coordinates and parametric curves|pre-trigfuncs|TR.PC.1-3|P.G.PC.A P.A.PE.A
pre-vectors|➡️|Vectors|pre-triangles|TR.V.1-7|P.N.VM.A P.N.VM.B P.N.VM.C
pre-data|📊|Models for data with two variables|a2-modeling m2-data||P.S.MD.A
# calc g12
calc-limits|🎯|Limits|pre-functions|C.LC.1-4 C.LC.7|C.F.LF.A
calc-asymptotes|∞|Limits at infinity and asymptotes|calc-limits|C.LC.5 C.LC.6|C.F.BF.A
calc-continuity|〰️|Continuity|calc-limits|C.LC.8-11|C.F.C.A
calc-derivative|📈|The derivative as a rate of change|calc-continuity|C.D.1 C.D.2|C.D.CD.A
calc-rules|⚙️|Derivative rules: product, quotient and chain|calc-derivative|C.D.3-10|C.D.AD.A
calc-tangent|📐|Tangent lines and the Mean Value Theorem|calc-derivative|C.D.11 C.D.12 C.AD.1|C.D.CD.B
calc-curve|🎢|Curve sketching with derivatives|calc-rules|C.AD.2-5|C.D.AD.B
calc-optimize|🏆|Optimization, motion and related rates|calc-curve|C.AD.6-11|C.D.AD.C
calc-riemann|📊|Riemann sums and the definite integral|calc-rules|C.I.1 C.I.2 C.I.6|C.I.UI.A
calc-ftc|🔗|The Fundamental Theorem of Calculus|calc-riemann|C.I.3 C.I.4|C.I.UI.B
calc-antideriv|🔁|Antiderivatives and substitution|calc-ftc|C.I.5|C.I.AI.A
calc-apps|🧊|Area, volume and accumulation with integrals|calc-antideriv|C.AI.1-6|C.I.AI.B
# stat g12
stat-design|🧪|Designing studies and collecting data|a2-inference m3-inference|PS.ED.1 PS.ED.5-7|
stat-describe|📊|Describing distributions|a2-normal m3-normal|PS.DA.1 PS.DA.8 PS.DA.9|
stat-normal|🔔|Normal distributions and z-scores|stat-describe|PS.DA.2 PS.DA.5|
stat-bivariate|📈|Regression and correlation|stat-describe|PS.DA.6 PS.DA.11|
stat-probability|🎲|Probability rules|a2-conditional m3-probability|PS.P.1 PS.P.2 PS.P.4 PS.P.10|
stat-random|🔀|Counting, odds and random variables|stat-probability|PS.P.3 PS.P.5-8|
stat-binomial|🪙|Binomial random variables|stat-random|PS.P.9|
stat-sampling|🎯|Sampling distributions and the central limit theorem|stat-normal stat-design|PS.DA.3 PS.DA.10 PS.ED.2-4|
stat-inference|📏|Confidence intervals and tests|stat-sampling|PS.DA.4 PS.DA.7 PS.DA.12|
# qr g12
qr-numbers|🔢|Numbers in context: percents, rates and estimates|a1-units m1-units|QR.N.1-7|
qr-finance|💳|Personal finance: interest, loans and credit|qr-numbers a2-exponential m3-exponential|QR.M.2 QR.M.3|MR.N.NQ.A
qr-business|🏪|Small business plans and budgets|qr-finance||MR.N.NQ.B
qr-ratios|⚖️|Ratios, rates and indices in the news|qr-numbers|QR.RP.1-6|
qr-models|🧪|Choosing and judging models|qr-ratios|QR.M.1 QR.M.4-6|
qr-linprog|🗺️|Linear programming|a1-systems m1-systems||MR.A.LP.A MR.A.LP.B
qr-data|📊|Reading and questioning data and graphs|a1-data m1-data|QR.S.1-8 QR.S.10|MR.D.ID.A
qr-normal|🔔|Normal distributions and confidence|qr-data|QR.S.9|MR.D.ND.A MR.D.ND.B
qr-risk|🎲|Probability, risk and expected value|qr-data|QR.P.1-4|
qr-measure|📐|Measurement, precision and design|geo-solids m3-solids||MR.G.GMD.A MR.G.GMD.B
# fin g12
fin-sets|⭕|Sets and Venn diagrams|a2-counting m3-probability|FM.S.1 FM.S.2|
fin-matrices|🔢|Matrices and systems of equations|a2-systems m1-matrices|FM.MA.1-6|
fin-counting|🔀|Counting and paths|fin-sets|FM.N.1 FM.N.2|
fin-graphs|🕸️|Networks, graph coloring and scheduling|fin-counting|FM.N.3-6|
fin-optimize|🏆|Bin packing, linear programming and the simplex method|fin-matrices|FM.O.1-3|
fin-probability|🎲|Probability, odds and Markov chains|fin-counting|FM.P.1-10|
"""

FILES = {
    "shared": {"id": "math-shared", "title": "Math: shared parts",
               "summary": "What every math curriculum here shares: ages 3 to 5, kindergarten to 8th grade, and the 4th-year courses after high school's third year."},
    "traditional": {"id": "math-traditional", "title": "Math (traditional)",
                    "summary": "Kindergarten to 8th grade, then Algebra I, Geometry and Algebra II, then a 4th-year course. Offered in Indiana and Tennessee."},
    "integrated": {"id": "math-integrated", "title": "Math (integrated)",
                   "summary": "Kindergarten to 8th grade, then Integrated Math I, II and III, then a 4th-year course. Offered in Tennessee."},
}

LEVEL_TITLE = {"k": "Kindergarten", **{f"g{n}": f"{n}{'st' if n == 1 else 'nd' if n == 2 else 'rd' if n == 3 else 'th'} grade" for n in range(1, 13)}}


def expand(code):
    m = re.match(r"^(.*\.)(\d+)-(\d+)$", code)
    if not m:
        return [code]
    return [m.group(1) + str(n) for n in range(int(m.group(2)), int(m.group(3)) + 1)]


def parse():
    out, area, level = [], None, None
    for line in TREE.strip().splitlines():
        line = line.strip()
        if not line:
            continue
        if line.startswith("#"):
            area, level = line[1:].split()
            continue
        sid, icon, title, req, inn, tn = [p.strip() for p in line.split("|")]
        out.append({"short": sid, "icon": icon, "title": title, "area": area, "level": level,
                    "requires": req.split(), "in": [c for x in inn.split() for c in expand(x)],
                    "tn": [c for x in tn.split() for c in expand(x)]})
    return out


def full(short):
    return short if short.startswith("prek-") else "math-" + short


def load_early():
    """The age 3 to 5 part, as it is: from shared.json, or the old single math.json."""
    for path in (os.path.join(OUT, "shared.json"), os.path.join(ROOT, "curriculum", "math.json")):
        if os.path.exists(path):
            d = json.load(open(path, encoding="utf8"))
            early = {c["id"] for c in d["chapters"] if c["level"] in ("age3", "age4", "age5")}
            lessons = {l for c in d["chapters"] if c["id"] in early for l in c["lessons"]}
            skills = {t for l in d["lessons"] if l["id"] in lessons for t in l["teaches"]}
            return {
                "courses": {c["id"]: [ch for ch in c["chapters"] if ch in early] for c in d["courses"]},
                "chapters": [c for c in d["chapters"] if c["id"] in early],
                "lessons": [l for l in d["lessons"] if l["id"] in lessons],
                "skills": [s for s in d["skills"] if s["id"] in skills],
                "generated": d.get("generated"), "license": d.get("license", "CC-BY-4.0"),
            }
    sys.exit("No shared.json or math.json to take the age 3 to 5 skills from")


def build(check=False):
    skills = parse()
    early = load_early()
    known = {s["id"] for s in early["skills"]} | {full(s["short"]) for s in skills}
    problems = []
    ids = [full(s["short"]) for s in skills]
    if len(ids) != len(set(ids)):
        problems.append("duplicate skill ids")
    for s in skills:
        for r in s["requires"]:
            if full(r) not in known:
                problems.append(f"{s['short']} needs unknown {r}")
    if check:
        problems += check_codes(skills)
    if problems:
        sys.exit("\n".join(problems))

    area_by_key = {a[0]: a for a in AREAS}
    docs = {}
    for name, head in FILES.items():
        docs[name] = {"format": "educate/curriculum", "specVersion": 1, **head, "license": early["license"],
                      "subject": {"slug": "math", "title": "Math"}}
        if name == "shared":
            docs[name]["shared"] = True
        else:
            docs[name]["variant"] = name
            if name == "traditional":
                docs[name]["default"] = True
        if early["generated"]:
            docs[name]["generated"] = early["generated"]
        docs[name].update({"courses": [], "chapters": [], "lessons": [], "skills": []})

    early_courses = early["courses"]
    for key, cid, title, icon, color, summary, file, choice in AREAS:
        doc = docs[file]
        mine = [s for s in skills if s["area"] == key]
        chapters = list(early_courses.get(cid, []))
        for level in dict.fromkeys(s["level"] for s in mine):
            ch = f"{cid}-{level}"
            chapters.append(ch)
            here = [s for s in mine if s["level"] == level]
            doc["chapters"].append({"id": ch, "title": LEVEL_TITLE[level], "level": level, "lessons": [full(s["short"]) + "-l" for s in here]})
            for s in here:
                sid = full(s["short"])
                skill = {"id": sid, "title": s["title"], "icon": s["icon"], "requires": [full(r) for r in s["requires"]],
                         "standards": [f"IN {c}" for c in s["in"]] + [f"TN {c}" for c in s["tn"]]}
                doc["skills"].append(skill)
                doc["lessons"].append({"id": sid + "-l", "title": s["title"], "teaches": [sid], "blocks": []})
        course = {"id": cid, "title": title, "summary": summary, "icon": icon, "color": color, "chapters": chapters}
        if choice:
            course["choice"] = {"group": "math-" + choice, "title": CHOICE_TITLE[choice]}
        doc["courses"].append(course)
    shared = docs["shared"]
    shared["chapters"] = early["chapters"] + shared["chapters"]
    shared["lessons"] = early["lessons"] + shared["lessons"]
    shared["skills"] = early["skills"] + shared["skills"]

    os.makedirs(OUT, exist_ok=True)
    for name, doc in docs.items():
        with open(os.path.join(OUT, name + ".json"), "w", encoding="utf8") as f:
            json.dump(doc, f, ensure_ascii=False, indent=2)
            f.write("\n")
    counts = {}
    for s in skills:
        counts[s["level"]] = counts.get(s["level"], 0) + 1
    print("skills per level:", counts, "total", len(skills))


def check_codes(skills):
    """Checks codes against standards extracted from the state PDFs (not in the repo)."""
    base = os.environ.get("STANDARDS_DIR", "/workspace/educate-e2e")
    try:
        inm = json.load(open(os.path.join(base, "in_math.json")))
        tn = json.load(open(os.path.join(base, "tn_math.json")))
    except OSError:
        return ["no extracted standards in " + base]
    ok = lambda code, table: code in table or any(k.startswith(code + ".") for k in table)
    out = []
    for s in skills:
        out += [f"{s['short']}: IN {c} not found" for c in s["in"] if not ok(c, inm)]
        out += [f"{s['short']}: TN {c} not found" for c in s["tn"] if not ok(c, tn)]
    return out


if __name__ == "__main__":
    build(check="--check" in sys.argv)
