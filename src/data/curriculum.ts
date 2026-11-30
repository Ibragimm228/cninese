import { hskUnitCopy } from './hskUnitCopy'
import { hsk1, hsk2, hsk3 } from './hskVocabulary'
import type { FoundationLevel, Lesson, Sentence, Unit, Word } from './types'

type W = [hanzi: string, pinyin: string, ru: string, note?: string]
type S = [tokens: string, ru: string]

type UnitSeed = {
  title: string
  subtitle: string
  hanzi: string
  color: string
  shadow: string
  words: W[]
  sentences: S[]
  tip: { title: string; body: string }
}

const seeds: UnitSeed[] = [
  {
    title: 'Первые слова',
    subtitle: 'Приветствия и вежливость',
    hanzi: '你好',
    color: '#22a06b',
    shadow: '#17784f',
    tip: {
      title: 'Тоны меняют смысл',
      body: 'В китайском 4 тона и нейтральный. mā (мама), má (конопля), mǎ (лошадь), mà (ругать) — разные слова. Всегда учи слово вместе с тоном.',
    },
    words: [
      ['你', 'nǐ', 'ты'],
      ['我', 'wǒ', 'я'],
      ['好', 'hǎo', 'хороший'],
      ['你好', 'nǐ hǎo', 'привет', 'Два третьих тона подряд: первый читается как второй — ní hǎo.'],
      ['他', 'tā', 'он'],
      ['她', 'tā', 'она'],
      ['是', 'shì', 'являться (быть)'],
      ['不', 'bù', 'не, нет', 'Перед 4-м тоном читается как bú: bú shì.'],
      ['老师', 'lǎoshī', 'учитель'],
      ['学生', 'xuésheng', 'студент'],
      ['谢谢', 'xièxie', 'спасибо'],
      ['再见', 'zàijiàn', 'до свидания'],
    ],
    sentences: [
      ['你好 老师', 'Здравствуйте, учитель'],
      ['我 是 学生', 'Я студент'],
      ['他 是 老师', 'Он учитель'],
      ['她 不 是 老师', 'Она не учитель'],
      ['谢谢 你', 'Спасибо тебе'],
      ['老师 再见', 'До свидания, учитель'],
    ],
  },
  {
    title: 'Знакомство',
    subtitle: 'Имя, страна, вопросы',
    hanzi: '认识',
    color: '#3d7bf7',
    shadow: '#2557c2',
    tip: {
      title: 'Частица 吗 делает вопрос',
      body: 'Добавь 吗 (ma) в конец утверждения — и получится вопрос: 你是老师 → 你是老师吗？ Порядок слов не меняется.',
    },
    words: [
      ['叫', 'jiào', 'звать'],
      ['什么', 'shénme', 'что, какой'],
      ['名字', 'míngzi', 'имя'],
      ['人', 'rén', 'человек'],
      ['中国', 'Zhōngguó', 'Китай'],
      ['俄罗斯', 'Éluósī', 'Россия'],
      ['哪', 'nǎ', 'какой (из)'],
      ['国', 'guó', 'страна'],
      ['吗', 'ma', 'частица вопроса'],
      ['呢', 'ne', 'а (ты)?'],
      ['很', 'hěn', 'очень'],
      ['认识', 'rènshi', 'знакомиться, знать'],
      ['高兴', 'gāoxìng', 'радостный'],
      ['这', 'zhè', 'это, этот'],
      ['那', 'nà', 'то, тот'],
    ],
    sentences: [
      ['你 叫 什么 名字', 'Как тебя зовут'],
      ['你 是 哪 国 人', 'Из какой ты страны'],
      ['我 是 俄罗斯 人', 'Я из России'],
      ['他 是 中国 人 吗', 'Он китаец?'],
      ['认识 你 很 高兴', 'Рад с тобой познакомиться'],
      ['我 很 好 你 呢', 'У меня всё хорошо а у тебя'],
      ['这 是 我 老师', 'Это мой учитель'],
    ],
  },
  {
    title: 'Числа',
    subtitle: 'Считаем до ста',
    hanzi: '一二三',
    color: '#f2b33d',
    shadow: '#c98a17',
    tip: {
      title: 'Числа — это конструктор',
      body: 'Десятки собираются как LEGO: 十 (10), 十一 (11), 二十 (20), 二十五 (25), 九十九 (99). Выучи 0–10 — и ты знаешь все числа до 99.',
    },
    words: [
      ['一', 'yī', 'один'],
      ['二', 'èr', 'два'],
      ['三', 'sān', 'три'],
      ['四', 'sì', 'четыре'],
      ['五', 'wǔ', 'пять'],
      ['六', 'liù', 'шесть'],
      ['七', 'qī', 'семь'],
      ['八', 'bā', 'восемь'],
      ['九', 'jiǔ', 'девять'],
      ['十', 'shí', 'десять'],
      ['几', 'jǐ', 'сколько (до 10)'],
      ['个', 'gè', 'счётное слово', 'Самое частое счётное слово: 一个人 — один человек.'],
      ['岁', 'suì', 'лет (возраст)'],
      ['多少', 'duōshao', 'сколько'],
    ],
    sentences: [
      ['你 几 岁', 'Сколько тебе лет'],
      ['我 二 十 岁', 'Мне двадцать лет'],
      ['三 个 人', 'Три человека'],
      ['多少 人', 'Сколько людей'],
      ['他 十 八 岁', 'Ему восемнадцать лет'],
    ],
  },
  {
    title: 'Семья',
    subtitle: 'Родные и друзья',
    hanzi: '家',
    color: '#e63b2e',
    shadow: '#b82a20',
    tip: {
      title: '的 — это «чей»',
      body: '的 (de) связывает владельца и предмет: 我的朋友 — мой друг. С близкими людьми 的 часто опускают: 我妈妈 — моя мама.',
    },
    words: [
      ['家', 'jiā', 'дом, семья'],
      ['爸爸', 'bàba', 'папа'],
      ['妈妈', 'māma', 'мама'],
      ['哥哥', 'gēge', 'старший брат'],
      ['姐姐', 'jiějie', 'старшая сестра'],
      ['儿子', 'érzi', 'сын'],
      ['女儿', 'nǚ’ér', 'дочь'],
      ['有', 'yǒu', 'иметь, есть'],
      ['没有', 'méiyǒu', 'не иметь, нет'],
      ['和', 'hé', 'и (с)'],
      ['的', 'de', 'частица «чей»'],
      ['朋友', 'péngyou', 'друг'],
      ['口', 'kǒu', 'счётное (члены семьи)'],
      ['我们', 'wǒmen', 'мы'],
    ],
    sentences: [
      ['我 有 一 个 哥哥', 'У меня есть старший брат'],
      ['我 家 有 四 口 人', 'В моей семье четыре человека'],
      ['她 没有 姐姐', 'У неё нет старшей сестры'],
      ['爸爸 和 妈妈', 'Папа и мама'],
      ['他 是 我 的 朋友', 'Он мой друг'],
      ['我们 是 朋友', 'Мы друзья'],
    ],
  },
  {
    title: 'Еда и напитки',
    subtitle: 'Заказываем в кафе',
    hanzi: '吃',
    color: '#8b5cf6',
    shadow: '#6a3fd1',
    tip: {
      title: 'Глагол не меняется',
      body: 'Никаких спряжений: 我吃, 你吃, 他吃 — везде просто 吃. Время показывают словами вроде «сегодня» или «вчера».',
    },
    words: [
      ['吃', 'chī', 'есть (кушать)'],
      ['喝', 'hē', 'пить'],
      ['米饭', 'mǐfàn', 'рис (варёный)'],
      ['茶', 'chá', 'чай'],
      ['水', 'shuǐ', 'вода'],
      ['苹果', 'píngguǒ', 'яблоко'],
      ['菜', 'cài', 'блюдо, овощи'],
      ['想', 'xiǎng', 'хотеть, думать'],
      ['要', 'yào', 'хотеть, нужно'],
      ['杯', 'bēi', 'стакан (счётное)'],
      ['好吃', 'hǎochī', 'вкусный'],
      ['饭店', 'fàndiàn', 'ресторан'],
      ['咖啡', 'kāfēi', 'кофе'],
    ],
    sentences: [
      ['我 想 喝 茶', 'Я хочу пить чай'],
      ['你 吃 米饭 吗', 'Ты ешь рис?'],
      ['这 个 菜 很 好吃', 'Это блюдо очень вкусное'],
      ['我 要 一 杯 水', 'Мне стакан воды'],
      ['妈妈 不 喝 咖啡', 'Мама не пьёт кофе'],
      ['我 想 吃 苹果', 'Я хочу съесть яблоко'],
    ],
  },
  {
    title: 'Время',
    subtitle: 'Дни, часы, даты',
    hanzi: '时间',
    color: '#0ea5a4',
    shadow: '#0b7c7b',
    tip: {
      title: 'От большего к меньшему',
      body: 'Даты и время идут от крупного к мелкому: год → месяц → число → время. 星期一 — понедельник (буквально «неделя-один»).',
    },
    words: [
      ['今天', 'jīntiān', 'сегодня'],
      ['明天', 'míngtiān', 'завтра'],
      ['昨天', 'zuótiān', 'вчера'],
      ['现在', 'xiànzài', 'сейчас'],
      ['点', 'diǎn', 'час (на часах)'],
      ['分钟', 'fēnzhōng', 'минута'],
      ['年', 'nián', 'год'],
      ['月', 'yuè', 'месяц, луна'],
      ['号', 'hào', 'число (дата)'],
      ['星期', 'xīngqī', 'неделя'],
      ['上午', 'shàngwǔ', 'утро (до полудня)'],
      ['下午', 'xiàwǔ', 'после полудня'],
    ],
    sentences: [
      ['现在 几 点', 'Сколько сейчас времени'],
      ['今天 星期 一', 'Сегодня понедельник'],
      ['明天 几 号', 'Какое завтра число'],
      ['现在 三 点', 'Сейчас три часа'],
      ['昨天 是 星期 五', 'Вчера была пятница'],
    ],
  },
  {
    title: 'Город',
    subtitle: 'Места и транспорт',
    hanzi: '去',
    color: '#ec4899',
    shadow: '#be2f74',
    tip: {
      title: 'Место — перед глаголом',
      body: 'Где происходит действие, говорят до глагола: 我在家吃饭 — «я дома ем». А куда идёшь — после: 我去学校.',
    },
    words: [
      ['去', 'qù', 'идти, ехать (туда)'],
      ['来', 'lái', 'приходить (сюда)'],
      ['在', 'zài', 'находиться в'],
      ['哪儿', 'nǎr', 'где, куда'],
      ['学校', 'xuéxiào', 'школа'],
      ['医院', 'yīyuàn', 'больница'],
      ['商店', 'shāngdiàn', 'магазин'],
      ['北京', 'Běijīng', 'Пекин'],
      ['火车站', 'huǒchēzhàn', 'вокзал'],
      ['回', 'huí', 'возвращаться'],
      ['坐', 'zuò', 'сидеть, ехать на'],
      ['出租车', 'chūzūchē', 'такси'],
      ['飞机', 'fēijī', 'самолёт'],
    ],
    sentences: [
      ['你 去 哪儿', 'Куда ты идёшь'],
      ['我 在 学校', 'Я в школе'],
      ['他 明天 去 北京', 'Завтра он едет в Пекин'],
      ['我们 坐 出租车 去 火车站', 'Мы едем на вокзал на такси'],
      ['妈妈 不 在 家', 'Мамы нет дома'],
      ['我 回 家', 'Я иду домой'],
    ],
  },
  {
    title: 'Покупки',
    subtitle: 'Цены и торг',
    hanzi: '买',
    color: '#f97316',
    shadow: '#c2560f',
    tip: {
      title: '买 и 卖 — близнецы',
      body: '买 mǎi (3-й тон) — покупать, 卖 mài (4-й тон) — продавать. Отличаются тоном и одной «шапочкой» сверху. Слушай тон внимательно!',
    },
    words: [
      ['买', 'mǎi', 'покупать'],
      ['钱', 'qián', 'деньги'],
      ['块', 'kuài', 'юань (разг.)'],
      ['衣服', 'yīfu', 'одежда'],
      ['东西', 'dōngxi', 'вещь'],
      ['多', 'duō', 'много'],
      ['少', 'shǎo', 'мало'],
      ['太', 'tài', 'слишком'],
      ['了', 'le', 'частица (изменение)'],
      ['贵', 'guì', 'дорогой'],
      ['大', 'dà', 'большой'],
      ['小', 'xiǎo', 'маленький'],
      ['喜欢', 'xǐhuan', 'нравиться, любить'],
    ],
    sentences: [
      ['这 个 多少 钱', 'Сколько это стоит'],
      ['太 贵 了', 'Слишком дорого'],
      ['我 想 买 衣服', 'Я хочу купить одежду'],
      ['我 很 喜欢 这 个', 'Мне это очень нравится'],
      ['十 块 钱', 'Десять юаней'],
      ['他 的 家 很 大', 'Его дом очень большой'],
    ],
  },
  {
    title: 'Учёба и досуг',
    subtitle: 'Читать, писать, говорить',
    hanzi: '学习',
    color: '#2563eb',
    shadow: '#1a45b0',
    tip: {
      title: '在 + глагол = «сейчас делаю»',
      body: 'Чтобы сказать, что действие идёт прямо сейчас, поставь 在 перед глаголом: 他在看书 — он (сейчас) читает книгу.',
    },
    words: [
      ['看', 'kàn', 'смотреть, читать'],
      ['听', 'tīng', 'слушать'],
      ['说', 'shuō', 'говорить'],
      ['写', 'xiě', 'писать'],
      ['字', 'zì', 'иероглиф'],
      ['汉语', 'Hànyǔ', 'китайский язык'],
      ['学习', 'xuéxí', 'учиться, изучать'],
      ['工作', 'gōngzuò', 'работать, работа'],
      ['睡觉', 'shuìjiào', 'спать'],
      ['电影', 'diànyǐng', 'фильм'],
      ['书', 'shū', 'книга'],
      ['会', 'huì', 'уметь, будет'],
    ],
    sentences: [
      ['我 会 说 汉语', 'Я умею говорить по-китайски'],
      ['他 在 看 书', 'Он читает книгу'],
      ['我们 学习 汉语', 'Мы изучаем китайский язык'],
      ['你 喜欢 看 电影 吗', 'Ты любишь смотреть фильмы'],
      ['爸爸 在 工作', 'Папа работает'],
      ['我 不 会 写 这 个 字', 'Я не умею писать этот иероглиф'],
    ],
  },
  {
    title: 'Погода и природа',
    subtitle: 'Небо, животные, чувства',
    hanzi: '天气',
    color: '#14b8a6',
    shadow: '#0e8a7c',
    tip: {
      title: '很 — не всегда «очень»',
      body: 'Прилагательные редко стоят одни: 今天很热 — «сегодня жарко». Здесь 很 — просто связка, без сильного «очень».',
    },
    words: [
      ['天气', 'tiānqì', 'погода'],
      ['热', 'rè', 'жаркий'],
      ['冷', 'lěng', 'холодный'],
      ['下雨', 'xià yǔ', 'идёт дождь'],
      ['猫', 'māo', 'кошка'],
      ['狗', 'gǒu', 'собака'],
      ['漂亮', 'piàoliang', 'красивый'],
      ['怎么样', 'zěnmeyàng', 'как (дела)?'],
      ['爱', 'ài', 'любить'],
      ['能', 'néng', 'мочь'],
      ['都', 'dōu', 'все, всё'],
    ],
    sentences: [
      ['今天 天气 怎么样', 'Какая сегодня погода'],
      ['今天 很 热', 'Сегодня жарко'],
      ['明天 会 下雨', 'Завтра будет дождь'],
      ['我 爱 我 的 猫', 'Я люблю свою кошку'],
      ['她 很 漂亮', 'Она очень красивая'],
      ['我 家 没有 狗', 'У нас дома нет собаки'],
      ['我们 都 是 学生', 'Мы все студенты'],
    ],
  },
]

const slug = (s: string) => Array.from(s).map((c) => c.codePointAt(0)!.toString(36)).join('')

const legacyUnits: Unit[] = seeds.map((seed, i) => {
  const id = `u${i + 1}`
  return {
    id,
    index: i,
    level: 1,
    title: seed.title,
    subtitle: seed.subtitle,
    hanzi: seed.hanzi,
    color: seed.color,
    shadow: seed.shadow,
    tip: seed.tip,
    words: seed.words.map(([hanzi, pinyin, ru, note]) => ({
      id: `w-${slug(hanzi)}`,
      hanzi,
      pinyin,
      ru,
      note,
    })),
    sentences: seed.sentences.map(([tokens, ru], j) => ({
      id: `${id}-s${j + 1}`,
      tokens: tokens.split(' '),
      ru,
    })),
  }
})

export const hskLevels = [1, 2, 3] as const

const legacyWords = new Map(legacyUnits.flatMap((u) => u.words).map((w) => [w.hanzi, w]))
const catalog = new Map(legacyWords)

function parseVocabulary(source: string): Word[] {
  return source.trim().split('\n').map((line) => {
    const [hanzi, pinyin, ru, label, audio] = line.split('|')
    const sense = label || undefined
    const legacy = !sense && catalog.get(hanzi)
    if (legacy) return legacy
    const id = `w-${slug(hanzi)}${sense ? `-${slug(sense)}` : ''}`
    const word: Word = { id, hanzi, pinyin, ru, sense, audio }
    if (!catalog.has(hanzi)) catalog.set(hanzi, word)
    return word
  })
}

export const wordsByLevel: Record<FoundationLevel, Word[]> = {
  1: parseVocabulary(hsk1),
  2: parseVocabulary(hsk2),
  3: parseVocabulary(hsk3),
}

const sizes = { 1: 11, 2: 15, 3: 20 }
const accents = [
  ['#22a06b', '#17784f'], ['#3d7bf7', '#2557c2'],
  ['#b45309', '#92400e'], ['#8b5cf6', '#6a3fd1'],
]
const newUnits = hskLevels.flatMap((level) => {
  const words = wordsByLevel[level].filter((w) => level !== 1 || !legacyWords.has(w.hanzi))
  return hskUnitCopy[level].map(([title, tip, body, ...examples], i): Unit => {
    const id = `hsk${level}-u${i + 1}`
    const batch = words.slice(i * sizes[level], (i + 1) * sizes[level])
    const [color, shadow] = accents[i % accents.length]
    return {
      id, index: i + (level === 1 ? legacyUnits.length : 0), level, title, subtitle: tip,
      hanzi: batch.find((w) => w.hanzi.length > 1)?.hanzi ?? batch[0].hanzi,
      color, shadow, words: batch, tip: { title: tip, body },
      sentences: examples.map(([tokens, ru], j) => ({ id: `${id}-s${j + 1}`, tokens: tokens.split(' '), ru })),
    }
  })
})

export const units = [...legacyUnits, ...newUnits]
export const allWords: Word[] = [...new Map(units.flatMap((u) => u.words).map((w) => [w.id, w])).values()]
export const wordById = new Map(allWords.map((w) => [w.id, w]))
export const wordByHanzi = new Map<string, Word>()
for (const w of allWords) if (!wordByHanzi.has(w.hanzi)) wordByHanzi.set(w.hanzi, w)

export const allSentences: Sentence[] = units.flatMap((u) => u.sentences)
export const sentenceById = new Map(allSentences.map((s) => [s.id, s]))

export const unitOfWord = new Map<string, Unit>()
for (const u of units) for (const w of u.words) unitOfWord.set(w.id, u)

const LESSON_TITLES = ['Новые слова', 'Ещё слова', 'Закрепление', 'Фразы', 'Практика']

export function buildLessons(courseUnits: Unit[], vocabulary: ReadonlyMap<string, Word>): Lesson[] {
  const lessons: Lesson[] = []
  for (const u of courseUnits) {
    const chunks: string[][] = []
    const ids = u.words.map((w) => w.id)
    const size = Math.ceil(ids.length / Math.ceil(ids.length / 4))
    for (let i = 0; i < ids.length; i += size) chunks.push(ids.slice(i, i + size))
    const assigned = new Set<string>()
    chunks.forEach((chunk, i) => {
      const known = new Set(chunks.slice(0, i + 1).flat().map((id) => vocabulary.get(id)!.hanzi))
      const isLast = i === chunks.length - 1
      const fits = u.sentences
        .filter((s) => !assigned.has(s.id))
        .filter((s) => s.tokens.every((t) => known.has(t) || !u.words.some((w) => w.hanzi === t)))
        .slice(0, isLast ? undefined : 2)
      fits.forEach((s) => assigned.add(s.id))
      lessons.push({
        id: `${u.id}-l${i + 1}`,
        unitId: u.id,
        index: i,
        title: LESSON_TITLES[i] ?? `Урок ${i + 1}`,
        kind: 'learn',
        newWordIds: chunk,
        sentenceIds: fits.map((s) => s.id),
      })
    })
    lessons.push({
      id: `${u.id}-review`,
      unitId: u.id,
      index: chunks.length,
      title: 'Повторение юнита',
      kind: 'review',
      newWordIds: [],
      sentenceIds: u.sentences.map((s) => s.id),
    })
    lessons.push({
      id: `${u.id}-test`,
      unitId: u.id,
      index: chunks.length + 1,
      title: 'Испытание',
      kind: 'test',
      newWordIds: [],
      sentenceIds: u.sentences.map((s) => s.id),
    })
  }
  return lessons
}

export const lessons: Lesson[] = buildLessons(units, wordById)
export const lessonById = new Map(lessons.map((l) => [l.id, l]))
export const lessonsOfUnit = (unitId: string) => lessons.filter((l) => l.unitId === unitId)

export function tokenWord(token: string): Word | undefined {
  return wordByHanzi.get(token)
}
