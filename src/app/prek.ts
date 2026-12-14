// The built-in Pre-K curriculum (about ages 3 to 5). Every activity is done with an adult.
// Drafted by AI and not reviewed by an early-childhood educator: the app says so.
import type { CurriculumDoc, Stage } from "./model.ts";

/** key, stage, icon, title, what to do, what to gather, got it when, needs (keys). */
type Row = [string, Stage, string, string, string, string, string, string?];

interface Area { key: string; icon: string; color: string; title: string; summary: string; rows: Row[]; ongoing?: boolean }

const AREAS: Area[] = [
  {
    key: "talk", icon: "🗣️", color: "#e4572e", title: "Talking & listening",
    summary: "Understanding language and using it to say what they mean.",
    rows: [
      ["name", 3, "🙋", "Says their name and age", "Play 'Who is here?' with stuffed animals. Each one says its name and age, then your child takes a turn.", "Stuffed animals", "Says first name when asked; Says or shows their age"],
      ["step1", 3, "👂", "Follows a one-step direction", "Make a silly helper game: 'Bring me a sock.' 'Put the bear on the chair.' Cheer each one.", "Everyday objects", "Does it without you pointing; Succeeds most of the time"],
      ["objects", 3, "🧸", "Names everyday things", "Fill a bag with familiar objects. Pull one out together and ask 'What is it? What do we do with it?'", "A bag and 8-10 household objects", "Names most objects; Says what some are for"],
      ["sentences", 3, "💬", "Speaks in short sentences", "Narrate play together and add one word to what they say: 'Truck go' becomes 'Yes, the red truck goes fast.'", "Any favourite toys", "Uses 3-4 words together; Familiar adults understand most of it"],
      ["questions", 4, "❓", "Asks and answers who, what, where", "At a meal or on a walk, take turns asking 'Who...?', 'What...?' and 'Where...?' questions.", "Nothing", "Answers who, what and where sensibly; Asks questions of their own", "sentences"],
      ["step2", 4, "✌️", "Follows two-step directions", "'Get your shoes, then sit by the door.' Make it an obstacle game with two actions in order.", "Everyday objects", "Does both steps; Keeps the order", "step1"],
      ["position", 4, "📦", "Uses in, on, under, behind", "Hide a toy in a box game. Ask them to put it under, behind, next to and on top. Then they hide it and tell you where.", "A box and a toy", "Puts the toy in the right place; Uses the words themselves", "step1"],
      ["story", 5, "📖", "Tells what happened in order", "After an outing, draw three quick pictures: first, next, last. Ask them to tell it to someone who wasn't there.", "Paper and crayons", "Tells events in a sensible order; Includes who and what", "questions"],
      ["step3", 5, "🧩", "Follows three-step directions", "Cook or tidy together with three steps: 'Wash the apple, put it on the plate, and tell me when done.'", "A simple chore", "Completes all three; Needs no more than one reminder", "step2"],
      ["converse", 5, "🔁", "Holds a back-and-forth conversation", "Pass a ball while chatting. Whoever holds it talks, then passes. Stay on one topic for several turns.", "A soft ball", "Takes turns without interrupting much; Stays on topic for 4 or more turns", "questions"],
    ],
  },
  {
    key: "read", icon: "📚", color: "#7b6cd9", title: "Books, sounds & letters",
    summary: "Loving books, hearing the sounds inside words and meeting letters.",
    rows: [
      ["books", 3, "📘", "Enjoys being read to", "Read one short picture book every day, in the same cosy spot. Let them pick it, and reread favourites as often as they like.", "Picture books", "Stays for a short book; Asks for books"],
      ["handle", 3, "📗", "Holds a book and turns pages", "Hand them the book upside down and see if they fix it. Let them turn each page. Point to the front and back.", "A sturdy book", "Holds it the right way up; Turns pages front to back", "books"],
      ["rhymehear", 3, "🎵", "Joins in songs and rhymes", "Sing nursery rhymes with actions. Pause before the last word and let them shout it.", "Nothing", "Fills in missing words; Does the actions"],
      ["myname", 4, "🏷️", "Recognizes their own name", "Write their name large on a card. Put it on their chair, cup and door. Play 'Find your name' among two other names.", "Paper, marker, tape", "Picks their name out from others; Spots its first letter", "handle"],
      ["print", 4, "🔤", "Knows that print carries words", "Run your finger under words as you read. Hunt for signs out and about: 'That says STOP.'", "Books and signs", "Points to words, not pictures, when asked where it says it; Notices print around them", "handle"],
      ["rhyme", 4, "🐱", "Hears and makes rhymes", "Say 'cat, hat, dog' and ask which one doesn't belong. Make up silly rhymes with their name.", "Nothing", "Picks rhyming pairs; Offers a rhyme, even a nonsense word", "rhymehear"],
      ["syllables", 4, "👏", "Claps the beats in words", "Clap family names and foods: ba-na-na. Count the claps together.", "Nothing", "Claps 1, 2 and 3 beat words correctly; Does it without copying you", "rhymehear"],
      ["letters1", 4, "🅰️", "Knows the letters in their name", "Build their name with magnet or paper letters. Mix it up and rebuild it, saying each letter.", "Magnet or paper letters", "Names most letters in their name; Puts them in order", "myname"],
      ["sounds1", 5, "🐍", "Hears the first sound in a word", "Sound basket: collect things that start with 'sss' or 'mmm'. Stretch the first sound as you say each one.", "A basket and small objects", "Says the first sound of a familiar word; Sorts two sounds apart", "syllables, rhyme"],
      ["letters", 5, "🔠", "Names many letters", "Introduce 2-3 letters a week. Go on letter hunts, trace them in salt or sand, and revisit old ones.", "Letter cards, a tray of salt or sand", "Names at least 15 letters, capitals are fine; Finds a named letter", "letters1"],
      ["lettersound", 5, "🔊", "Links some letters to sounds", "Say a sound and have them jump to the right letter card on the floor. Start with m, s, a, t, p.", "Letter cards", "Gives the sound for at least 10 letters", "letters, sounds1"],
      ["retell", 5, "🎭", "Retells a familiar story", "After a well-loved book, act it out with toys. Ask 'What happened first? Then what? How did it end?'", "A favourite book and toys", "Tells beginning, middle and end; Names the main characters", "books"],
    ],
  },
  {
    key: "hands", icon: "✏️", color: "#f2a33a", title: "Drawing & busy hands",
    summary: "The small muscles needed to draw, cut and one day write.",
    rows: [
      ["scribble", 3, "🖍️", "Scribbles with purpose", "Tape big paper to the floor or wall and draw together with chunky crayons. Ask about the picture.", "Large paper, chunky crayons, tape", "Makes marks on purpose; Tells you what it is"],
      ["squeeze", 3, "💪", "Squeezes, rolls and pinches", "Play dough: roll snakes, make balls, hide beads of dough and pinch them out. Or squeeze sponges in the bath.", "Play dough or sponges", "Rolls a snake; Pinches with thumb and finger"],
      ["thread", 3, "📿", "Threads large beads or pasta", "Make a necklace by threading big pasta onto a shoelace.\nSafety: stay with them; small pieces and cords are choking and strangling risks.", "Large tube pasta, a shoelace", "Threads 4 or more; Uses both hands together", "squeeze"],
      ["lines", 3, "➖", "Copies lines and circles", "Drive a toy car along a chalk road, then draw the road: down, across, round and round.", "Chalk or crayons, a toy car", "Copies a down line, a flat line and a circle", "scribble"],
      ["grip", 4, "✍️", "Holds a crayon with fingers", "Use short broken crayons, which invite a pinch grip. Draw on paper taped upright on a wall.", "Broken crayon pieces, paper", "Holds with thumb and fingers, not a fist; Keeps it up for a whole picture", "squeeze"],
      ["snip", 4, "✂️", "Snips with scissors", "Cut play dough snakes first, then snip fringe into paper strips. 'Thumbs up' to hold the scissors.\nSafety: child scissors, always supervised.", "Child safety scissors, play dough, paper", "Opens and closes the scissors; Snips a strip in one cut", "squeeze"],
      ["cross", 4, "➕", "Draws a cross and a square", "Make crosses with sticks first, then draw them. Draw a square as four lines to make a window.", "Sticks, crayons", "Copies a cross; Copies a square with corners", "lines"],
      ["person", 4, "🧍", "Draws a person", "Look in a mirror and name parts. Draw each other. Don't correct, just ask 'Where do your ears go?'", "Mirror, paper, crayons", "Draws a head plus 3 or more parts", "lines"],
      ["cutline", 5, "🌀", "Cuts along a line", "Draw thick straight, then curved lines for them to cut. Make a paper crown together.\nSafety: child scissors, supervised.", "Child scissors, paper, thick marker", "Stays close to a straight line; Turns the paper for curves", "snip"],
      ["writename", 5, "📝", "Writes their first name", "Build each letter with sticks or dough, then write it. Start at the top. Reversed letters are normal.", "Dough, paper, crayons", "Writes most letters in order, readable to you", "grip, cross, letters1:read"],
    ],
  },
  {
    key: "math", icon: "🔢", color: "#3a86c8", title: "Numbers & counting",
    summary: "What numbers mean, not just saying them.",
    rows: [
      ["onetwo", 3, "✌️", "Understands one and two", "At snack, ask for 'one cracker', then 'two'. Hand out one spoon to each person.", "Snacks, spoons", "Gives exactly 1 or 2 when asked"],
      ["more", 3, "🍇", "Picks which has more", "Make two piles, one much bigger. 'Which has more?' Then even them out: 'Now they're the same.'", "Blocks or snacks", "Picks the bigger pile; Understands 'all gone' and 'more'"],
      ["count5rote", 3, "🖐️", "Counts aloud to 5", "Count stairs, jumps and buttons together every day. Sing counting songs.", "Nothing", "Says 1 to 5 in order on their own"],
      ["give3", 4, "🫐", "Counts out up to 5 things", "Toy restaurant: 'I'd like three berries, please.' Touch and move each one while counting.", "Small toys or food", "Touches each once while counting; Stops at the number asked; Says how many there are", "count5rote, onetwo"],
      ["count10rote", 4, "🔟", "Counts aloud to 10", "Count down to a rocket launch, and up while waiting: swings, brushing teeth.", "Nothing", "Says 1 to 10 in order", "count5rote"],
      ["subitize", 4, "🎲", "Sees 1 to 3 without counting", "Flash a few dots or fingers briefly: 'How many did you see?' Play a dice game.", "A die or dot cards", "Names 1, 2 or 3 at a glance", "give3"],
      ["numerals5", 4, "5️⃣", "Recognizes numerals 1 to 5", "Label five cups 1-5 and put that many pom-poms or pasta in each. Hunt for numbers on doors.\nSafety: watch small items.", "Cups, pasta or large pom-poms", "Names numerals 1-5 out of order; Matches numeral to amount", "give3"],
      ["count10obj", 5, "🧮", "Counts 10 things", "Set the table or line up cars. Count, then spread them out and ask 'How many now?'", "10 small objects", "Counts 10 accurately; Knows the last number is the total; Knows spreading them doesn't change it", "give3, count10rote"],
      ["numerals10", 5, "🔢", "Recognizes numerals 0 to 10", "Number cards on the floor: call one and hop to it. Put them in order to make a number road.", "Cards numbered 0-10", "Names 0-10 out of order; Puts them mostly in order", "numerals5, count10obj"],
      ["compare", 5, "⚖️", "Compares two groups", "Deal cards or blocks into two piles. Match them up one to one to see which has more, less or the same.", "Blocks or picture cards", "Says more, fewer or same correctly up to 10", "more, count10obj"],
      ["addaway", 5, "🚌", "Adds and takes away with objects", "Bus game: 2 toys ride, 1 more gets on. How many now? Someone gets off.", "Toys and a box", "Solves adding and taking away within 5 using toys", "give3, count10obj"],
      ["count20", 5, "🚀", "Counts aloud to 20", "Count while bouncing a ball. The teens are odd words, so say them often and playfully.", "A ball", "Says 1 to 20, small slips are fine", "count10rote"],
    ],
  },
  {
    key: "shapes", icon: "🔺", color: "#2f9e8f", title: "Shapes, sorting & patterns",
    summary: "Noticing how things are alike, different and arranged.",
    rows: [
      ["match", 3, "🧦", "Matches things that are the same", "Sort laundry together: find the sock's partner.", "Socks or picture pairs", "Matches pairs without help"],
      ["colors", 3, "🌈", "Names basic colours", "Colour hunt: 'Find something red.' Do one colour a day, then ask 'What colour is this?'", "Things around the house", "Names red, blue, yellow and green; Then most common colours"],
      ["bigsmall", 3, "🐘", "Knows big and small", "Line up a big and a small spoon, shoe and bear. Make yourself big and small.", "Pairs of objects", "Points to big and small correctly"],
      ["sort1", 3, "🗂️", "Sorts by one thing", "Sort toys into bowls by colour, then another day by kind.", "Bowls and mixed toys", "Keeps sorting by the same rule", "match"],
      ["shapes3", 4, "⭕", "Names circle, square, triangle", "Cut big shapes and hide them. Find shapes in the house: plates, windows, roof.\nSafety: adult does the cutting.", "Paper shapes", "Names all three; Finds them in real things", "match"],
      ["pattern", 4, "🔴", "Copies and continues a pattern", "Make red-blue-red-blue with blocks, or clap-stomp. Ask 'What comes next?'", "Two colours of blocks", "Copies an AB pattern; Says what comes next", "sort1, colors"],
      ["longer", 4, "📏", "Compares long, tall and heavy", "Build two towers. Line up sticks. Hold a can in one hand and a feather in the other.", "Blocks, sticks, objects", "Uses longer, shorter, taller, heavier correctly", "bigsmall"],
      ["puzzle", 4, "🧩", "Finishes a simple puzzle", "Do a 6-12 piece puzzle together. Talk about edges and turning pieces.", "A floor or wooden puzzle", "Finishes it, turning pieces to fit", "match"],
      ["shapes5", 5, "🔷", "Describes more shapes", "Feel shapes in a mystery bag. Count sides and corners. Add rectangle and diamond.", "Bag and shape pieces", "Names 5 shapes; Counts sides and corners", "shapes3"],
      ["sort2", 5, "🔀", "Sorts two different ways", "Sort buttons or toys by colour, then say 'Can you sort them another way?'\nSafety: buttons are a choking risk.", "Large mixed objects", "Re-sorts by a new rule; Explains the rule", "sort1"],
      ["pattern2", 5, "🎨", "Makes their own pattern", "Make bead or sticker patterns and let them invent one for you to finish.", "Stickers, blocks or large beads", "Creates and explains a repeating pattern, such as AAB or ABC", "pattern"],
      ["order", 5, "📶", "Puts things in size order", "Line up three to five cups or bears from smallest to biggest.", "Nesting cups", "Orders 5 items by size", "longer"],
    ],
  },
  {
    key: "world", icon: "🔬", color: "#5fad56", title: "Science & the world",
    summary: "Looking closely, wondering and finding out.",
    rows: [
      ["senses", 3, "👃", "Explores with their senses", "Smell, touch and listen on a walk. 'Is it rough or smooth? Loud or quiet?'\nSafety: no tasting unless you say so.", "Outdoors or a tray of textures", "Describes something using a sense word"],
      ["animals", 3, "🐄", "Knows common animals", "Make animal sounds and moves. Match babies to grown-ups: puppy and dog, calf and cow.", "Animal toys or pictures", "Names 10 animals; Knows some sounds"],
      ["body", 3, "🦵", "Names parts of the body", "Sing 'Head, shoulders, knees and toes', then stick a sticker on a named part.", "Stickers", "Points to and names 8 or more parts"],
      ["weather", 4, "⛅", "Talks about weather", "Look out each morning, draw the weather on a calendar and choose clothes to match.", "Paper calendar, crayons", "Describes today's weather; Picks suitable clothes", "senses"],
      ["daynight", 4, "🌙", "Knows day and night routines", "Draw the day in pictures: wake, eat, play, sleep. Watch for the moon.", "Picture cards", "Puts morning, afternoon and night activities in order", "senses"],
      ["grow", 4, "🌱", "Watches something grow", "Plant beans in a clear cup with damp paper towel. Look every day and draw changes.\nSafety: dry beans are a choking risk.", "Beans, clear cup, paper towel", "Says plants need water and light; Notices changes", "senses"],
      ["living", 5, "🐛", "Sorts living and not living", "Collect or photograph things on a walk and sort them. 'Does it grow? Does it eat or drink?'", "A basket or camera", "Sorts most correctly and says why", "grow, animals"],
      ["predict", 5, "🛁", "Guesses, then tests", "Sink or float: guess first, then try each thing. Ask 'Were you right? What happened?'\nSafety: never leave water unattended.", "Tub of water, household things", "Makes a guess before testing; Says what actually happened", "senses"],
      ["seasons", 5, "🍂", "Notices seasons changing", "Adopt a tree. Visit monthly, draw it and compare the drawings.", "Paper, crayons", "Names the seasons; Describes one change for each", "weather"],
      ["home", 5, "🗺️", "Knows their place and people", "Draw a map of your home, then your street. Talk about who helps: doctors, firefighters, mail carriers.", "Paper, crayons", "Names their town; Says what some helpers do", "daynight"],
    ],
  },
  {
    key: "heart", icon: "💛", color: "#c75fa3", title: "Feelings & friends",
    summary: "Knowing feelings, calming down and getting along.",
    rows: [
      ["feel", 3, "😊", "Names happy, sad and mad", "Make faces in a mirror. Name feelings as they happen: 'You look mad that we stopped.'", "Mirror", "Labels happy, sad and mad in self or others"],
      ["comfort", 3, "🤗", "Accepts comfort when upset", "Make a calm corner together with a soft toy and blanket. Sit with them; don't send them there as punishment.", "Cushion, soft toy", "Lets you help them settle; Uses a comfort item"],
      ["separate", 3, "👋", "Says goodbye and copes", "Practise short, cheerful goodbyes with a promise you keep: 'Back after your snack.'", "Nothing", "Settles within a few minutes; Trusts you'll return"],
      ["turns", 3, "🔄", "Takes short turns", "Roll a ball: 'My turn, your turn.' Then add a second child or toy.", "A ball", "Waits for one turn without grabbing"],
      ["calm", 4, "🎈", "Uses a way to calm down", "Practise 'balloon breaths' when calm: smell the flower, blow the candle. Use it together when upset.", "Nothing", "Takes calming breaths with a reminder; Comes back to play", "comfort, feel"],
      ["share", 4, "🤝", "Shares and waits", "Use a sand timer for popular toys. Bake and hand out pieces.", "A sand timer", "Hands over a toy when the time is up; Offers to share sometimes", "turns"],
      ["words", 4, "🛑", "Uses words instead of hitting", "Act out with toys: two bears want one car. Practise 'Stop, I'm using it' and 'Can I have a turn?'", "Two soft toys", "Uses words in a real disagreement; Asks an adult for help", "feel, turns"],
      ["empathy", 5, "🫂", "Notices how others feel", "While reading, ask 'How do they feel? What could help?' Make a get-well card for someone.", "Books, paper", "Guesses another's feeling; Offers help or comfort", "feel"],
      ["rules", 5, "📋", "Follows group rules", "Make 3 family rules with pictures together. Play a simple board game that has rules.", "Paper, a simple game", "Follows the rules with few reminders; Copes with losing", "share"],
      ["solve", 5, "💡", "Solves small problems with friends", "When a squabble happens: name the problem, think of two ideas, pick one and try it.", "Nothing", "Suggests a fair idea; Tries it", "words, share"],
    ],
  },
  {
    key: "self", icon: "🧦", color: "#8a6d5a", title: "Looking after myself",
    summary: "Everyday independence and staying safe.",
    rows: [
      ["cup", 3, "🥤", "Drinks from a cup and uses a spoon", "Let them pour from a tiny jug and scoop at meals. Expect spills and have a cloth ready.", "Small cup, spoon, cloth", "Drinks and scoops with little spilling"],
      ["wash", 3, "🧼", "Washes and dries hands", "Sing while soaping: backs, between fingers, thumbs. Put a step stool at the sink.\nSafety: check water temperature.", "Soap, stool, towel", "Washes all over and dries without much help"],
      ["undress", 3, "👕", "Takes off clothes and shoes", "Race to take off socks and coat. Show one step at a time.", "Loose clothes", "Removes shoes, socks and coat"],
      ["tidy", 3, "🧺", "Helps tidy up", "Picture labels on bins. Sing a clean-up song and do it together.", "Bins and labels", "Puts several things where they belong when asked"],
      ["toilet", 4, "🚽", "Uses the toilet", "Follow your child's readiness, keep it calm and never shame accidents. Teach wiping and washing after. Some children are ready earlier or later.", "Child seat or potty", "Goes in time during the day; Wipes and washes with reminders", "wash"],
      ["dress", 4, "👖", "Dresses with little help", "Lay clothes out the right way round. Offer two choices. Flip-the-coat trick for jackets.", "Easy clothes", "Puts on shirt, trousers and shoes", "undress"],
      ["teeth", 4, "🪥", "Brushes teeth with help", "Brush together for two minutes with a song. They go first, you finish.", "Toothbrush, toothpaste", "Brushes all areas with coaching", "wash"],
      ["fasten", 5, "🤐", "Manages zips and buttons", "Practise on a coat laid on the table, big buttons first.", "Coat, shirt with large buttons", "Zips a coat once started; Does large buttons", "dress"],
      ["contact", 5, "📞", "Knows names and how to get help", "Sing your phone number. Practise full name, parents' names and calling emergency services on a toy phone.", "Toy phone", "Says full name and a parent's name; Knows when to call for help; Says your number", "home:world"],
      ["safety", 5, "🚸", "Follows basic safety rules", "Practise at real places: stop at the curb, hold hands in car parks. Talk about safe and unsafe touch, and that their body is theirs to say no about.", "Walks outside", "Stops at the curb; Knows to tell a trusted adult if something feels wrong"],
    ],
  },
  {
    key: "move", icon: "🤸", color: "#e8a317", title: "Moving my body", ongoing: true,
    summary: "Balance, strength and coordination. Play outside daily.",
    rows: [
      ["run", 3, "🏃", "Runs and stops", "Play red light, green light.", "Open space", "Runs without falling often; Stops on the signal"],
      ["jump", 3, "🐸", "Jumps with both feet", "Jump over a line of tape and off a low step like a frog.\nSafety: soft landing, low height.", "Tape, low step", "Takes off and lands with both feet"],
      ["kick", 3, "⚽", "Throws and kicks a ball", "Roll, throw and kick a big soft ball to you or into a basket.", "Soft ball, basket", "Throws overhand; Kicks a still ball"],
      ["stairs", 4, "🪜", "Climbs stairs and playgrounds", "Visit a playground often. Count steps as you climb.\nSafety: stay within reach.", "Stairs, playground", "Climbs stairs alternating feet; Climbs a small ladder", "jump"],
      ["balance", 4, "🦩", "Balances on one foot", "Be flamingos. Walk a line of tape heel to toe.", "Tape", "Stands on one foot for 5 seconds", "run"],
      ["catch", 4, "🏐", "Catches a big ball", "Stand close and throw gently to their chest, then step back bit by bit.", "Large soft ball", "Catches with arms or hands most times", "kick"],
      ["hop", 5, "🐇", "Hops and gallops", "Hopscotch with chalk. Gallop like horses.", "Chalk", "Hops 5 times on one foot; Gallops smoothly", "balance"],
      ["skills", 5, "🚲", "Pedals or pumps a swing", "Practise on a trike or bike, or teach 'legs out, legs back' on a swing.\nSafety: helmet for anything with wheels.", "Trike or bike, helmet", "Pedals and steers, or keeps a swing going", "stairs"],
    ],
  },
  {
    key: "create", icon: "🎨", color: "#9b3fc4", title: "Art, music & pretend",
    summary: "Imagining, making and performing.",
    rows: [
      ["paint", 3, "🖌️", "Explores paint and materials", "Finger paint, stamp with vegetables, glue leaves. Enjoy the process, not the result.", "Washable paint, paper, glue", "Tries new materials; Keeps at it for a while"],
      ["music", 3, "🥁", "Moves to music", "Dance and freeze. Bang pot drums loud and soft, fast and slow.", "Music, pots, spoons", "Moves to the beat sometimes; Stops with the music"],
      ["pretend", 3, "🫖", "Plays pretend", "Have a tea party or feed a doll. Follow their lead.", "Toy dishes, dolls, boxes", "Uses one thing as another, such as a block phone"],
      ["build", 4, "🧱", "Builds with a plan", "'What will you make?' Then build with blocks or boxes and photograph it.", "Blocks, cardboard boxes", "Says what they're building; Sticks with it", "pretend"],
      ["role", 4, "🦸", "Takes on a role", "Play shop, doctor or bus driver with simple props. Swap roles.", "Dress-up bits", "Stays in character; Plays along with another person's idea", "pretend"],
      ["rhythm", 4, "🪘", "Copies a rhythm", "Clap a short pattern for them to echo, then let them lead.", "Nothing", "Echoes a 3-4 beat clap", "music"],
      ["create", 5, "🏰", "Makes something and tells about it", "Offer a box of scraps: 'Make anything.' Then host an art show where they explain it.", "Scraps, tape, glue", "Plans and finishes a piece; Explains their choices", "paint"],
      ["perform", 5, "🎤", "Sings or acts for others", "Put on a short family show with a song or story. Clap for effort. Never force it.", "Nothing", "Joins in a performance; Remembers most of a song", "music, role"],
    ],
  },
];

const STAGES: { stage: Stage; title: string }[] = [
  { stage: 3, title: "Around 3" },
  { stage: 4, title: "Around 4" },
  { stage: 5, title: "Ready for K" },
];

export const PREK_ID = "educate-prek";

export function preK(): CurriculumDoc {
  const doc: CurriculumDoc = {
    format: "educate/curriculum",
    specVersion: 1,
    id: PREK_ID,
    title: "Pre-K (ages 3-5)",
    summary: "From the first days of preschool to ready for kindergarten. Every activity is done together with an adult.",
    license: "CC-BY-4.0",
    generated: { model: "claude-sonnet-5-5", reviewedByHuman: false },
    courses: [], chapters: [], lessons: [], skills: [],
  };
  const sid = (area: string, key: string) => `prek-${area}-${key}`;
  for (const a of AREAS) {
    const chapters = STAGES.map(({ stage, title }) => ({
      id: `prek-${a.key}-ch${stage}`, title, stage, lessons: [] as string[],
    }));
    doc.courses.push({ id: `prek-${a.key}`, title: a.title, summary: a.summary, icon: a.icon, color: a.color, chapters: chapters.map((c) => c.id), ...(a.ongoing ? { ongoing: true } : {}) });
    doc.chapters.push(...chapters);
    for (const [key, stage, icon, title, how, gather, gotIt, needs] of a.rows) {
      const id = sid(a.key, key);
      doc.skills.push({
        id, title, icon,
        // "key" is in this area; "key:area" points into another.
        requires: needs ? needs.split(",").map((n) => { const [k, ar] = n.trim().split(":"); return sid(ar || a.key, k); }) : [],
      });
      doc.lessons.push({
        id: id + "-l", title, teaches: [id],
        blocks: [{
          id: id + "-b", type: "offlineTask", typeVersion: 1, required: true, points: 0,
          data: { instructions: how, materials: gather, checklist: gotIt.split(";").map((x) => x.trim()) },
        }],
      });
      chapters.find((c) => c.stage === stage)!.lessons.push(id + "-l");
    }
  }
  return doc;
}
