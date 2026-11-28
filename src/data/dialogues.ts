import type { CompanionId } from './companions'
import type { HskLevel } from './types'

type Line = { hanzi: string; pinyin: string; ru: string }
type Turn = { prompt: Line; replies: [Line, Line]; correct: 0 | 1; hint: string }
export type Dialogue = { id: string; level: HskLevel; title: string; turns: [Turn, Turn] }

const say = (hanzi: string, pinyin: string, ru: string): Line => ({ hanzi, pinyin, ru })
const turn = (prompt: Line, replies: [Line, Line], correct: 0 | 1, hint: string): Turn => ({ prompt, replies, correct, hint })

export const dialogueReactions: Record<CompanionId, { right: Line; wrong: Line }> = {
  chrollo: {
    right: say('很好。', 'Hěn hǎo.', 'Очень хорошо.'),
    wrong: say('再想想。', 'Zài xiǎngxiang.', 'Подумай ещё.'),
  },
  kuroko: {
    right: say('对了。', 'Duì le.', 'В точку.'),
    wrong: say('慢慢来。', 'Mànmàn lái.', 'Не спеши.'),
  },
  ichigo: {
    right: say('没错！', 'Méi cuò!', 'Точно!'),
    wrong: say('再来一次！', 'Zài lái yí cì!', 'Ещё раз!'),
  },
  anya: {
    right: say('太好了！', 'Tài hǎo le!', 'Ура, здорово!'),
    wrong: say('再试试吧！', 'Zài shìshi ba!', 'Давай ещё попробуем!'),
  },
  vazira: {
    right: say('太棒了！笑一个！', 'Tài bàng le! Xiào yí ge!', 'Отлично! Улыбнись!'),
    wrong: say('没关系，我们再来一次。', 'Méi guānxi, wǒmen zài lái yí cì.', 'Ничего страшного, попробуем ещё раз.'),
  },
}

export const dialogues: Dialogue[] = [
  { id: 'tea', level: 1, title: 'Чайная', turns: [
    turn(say('你想喝什么？', 'Nǐ xiǎng hē shénme?', 'Что хочешь выпить?'), [
      say('我想吃米饭。', 'Wǒ xiǎng chī mǐfàn.', 'Я хочу риса.'),
      say('我想喝茶。', 'Wǒ xiǎng hē chá.', 'Я хочу чаю.'),
    ], 1, 'Тебя спросили, что ты хочешь пить, а не есть.'),
    turn(say('你想吃什么？', 'Nǐ xiǎng chī shénme?', 'Что хочешь поесть?'), [
      say('我想吃米饭。', 'Wǒ xiǎng chī mǐfàn.', 'Я хочу риса.'),
      say('我想喝水。', 'Wǒ xiǎng hē shuǐ.', 'Я хочу воды.'),
    ], 0, 'Найди ответ с 吃 — «есть».'),
  ] },
  { id: 'introduce', level: 1, title: 'Знакомство', turns: [
    turn(say('你叫什么名字？', 'Nǐ jiào shénme míngzi?', 'Как тебя зовут?'), [
      say('我叫李明。', 'Wǒ jiào Lǐ Míng.', 'Меня зовут Ли Мин.'),
      say('我是学生。', 'Wǒ shì xuésheng.', 'Я учащийся.'),
    ], 0, 'Назови имя.'),
    turn(say('你是学生吗？', 'Nǐ shì xuésheng ma?', 'Ты учащийся?'), [
      say('我喜欢看书。', 'Wǒ xǐhuan kàn shū.', 'Я люблю читать.'),
      say('是，我是学生。', 'Shì, wǒ shì xuésheng.', 'Да, я учащийся.'),
    ], 1, 'Ответь, учишься ли ты.'),
  ] },
  { id: 'apples', level: 1, title: 'В магазине', turns: [
    turn(say('你想买什么？', 'Nǐ xiǎng mǎi shénme?', 'Что хочешь купить?'), [
      say('我想买苹果。', 'Wǒ xiǎng mǎi píngguǒ.', 'Хочу купить яблоки.'),
      say('我去学校。', 'Wǒ qù xuéxiào.', 'Я иду в школу.'),
    ], 0, 'Скажи, что хочешь купить.'),
    turn(say('你买几个苹果？', 'Nǐ mǎi jǐ ge píngguǒ?', 'Сколько яблок берёшь?'), [
      say('我买书。', 'Wǒ mǎi shū.', 'Я покупаю книгу.'),
      say('我买三个。', 'Wǒ mǎi sān ge.', 'Беру три.'),
    ], 1, 'Ответ на 几个 содержит количество.'),
  ] },
  { id: 'coffee', level: 2, title: 'Кофе и лапша', turns: [
    turn(say('你要喝咖啡吗？', 'Nǐ yào hē kāfēi ma?', 'Будешь кофе?'), [
      say('我在看报纸。', 'Wǒ zài kàn bàozhǐ.', 'Я читаю газету.'),
      say('要，我想喝咖啡。', 'Yào, wǒ xiǎng hē kāfēi.', 'Да, хочу кофе.'),
    ], 1, 'Прими заказ на кофе.'),
    turn(say('你要吃面条吗？', 'Nǐ yào chī miàntiáo ma?', 'Будешь лапшу?'), [
      say('要，我想吃面条。', 'Yào, wǒ xiǎng chī miàntiáo.', 'Да, хочу лапшу.'),
      say('我明天去游泳。', 'Wǒ míngtiān qù yóuyǒng.', 'Завтра я пойду плавать.'),
    ], 0, 'Здесь речь о еде, а не о планах на завтра.'),
  ] },
  { id: 'swim', level: 2, title: 'У бассейна', turns: [
    turn(say('你喜欢游泳吗？', 'Nǐ xǐhuan yóuyǒng ma?', 'Ты любишь плавать?'), [
      say('喜欢，我每天都游泳。', 'Xǐhuan, wǒ měi tiān dōu yóuyǒng.', 'Да, плаваю каждый день.'),
      say('这杯咖啡很贵。', 'Zhè bēi kāfēi hěn guì.', 'Этот кофе дорогой.'),
    ], 0, 'Ответь на вопрос о плавании.'),
    turn(say('你什么时候去游泳？', 'Nǐ shénme shíhou qù yóuyǒng?', 'Когда ты ходишь плавать?'), [
      say('我会打篮球。', 'Wǒ huì dǎ lánqiú.', 'Я умею играть в баскетбол.'),
      say('我早上去。', 'Wǒ zǎoshang qù.', 'Хожу утром.'),
    ], 1, 'Укажи время.'),
  ] },
  { id: 'station', level: 2, title: 'Дорога к вокзалу', turns: [
    turn(say('火车站离这儿远吗？', 'Huǒchēzhàn lí zhèr yuǎn ma?', 'Вокзал далеко отсюда?'), [
      say('不远。', 'Bù yuǎn.', 'Недалеко.'),
      say('今天是星期一。', 'Jīntiān shì xīngqīyī.', 'Сегодня понедельник.'),
    ], 0, 'Скажи, далеко ли идти.'),
    turn(say('我们怎么去火车站？', 'Wǒmen zěnme qù huǒchēzhàn?', 'Как нам добраться до вокзала?'), [
      say('我喝过茶。', 'Wǒ hē guo chá.', 'Я уже пил чай.'),
      say('我们走着去吧。', 'Wǒmen zǒuzhe qù ba.', 'Давай пойдём пешком.'),
    ], 1, 'Предложи способ добраться.'),
  ] },
  { id: 'metro', level: 3, title: 'Ищем метро', turns: [
    turn(say('这附近有地铁站吗？', 'Zhè fùjìn yǒu dìtiězhàn ma?', 'Рядом есть станция метро?'), [
      say('有，就在超市旁边。', 'Yǒu, jiù zài chāoshì pángbiān.', 'Да, прямо рядом с супермаркетом.'),
      say('我周末有空。', 'Wǒ zhōumò yǒu kòng.', 'Я свободен на выходных.'),
    ], 0, 'Подскажи, где станция.'),
    turn(say('我们坐地铁还是坐公共汽车？', 'Wǒmen zuò dìtiě háishi zuò gōnggòng qìchē?', 'Поедем на метро или на автобусе?'), [
      say('我正在做作业。', 'Wǒ zhèngzài zuò zuòyè.', 'Я сейчас делаю домашнее задание.'),
      say('坐地铁吧。', 'Zuò dìtiě ba.', 'Давай на метро.'),
    ], 1, 'Выбери один вид транспорта.'),
  ] },
  { id: 'library', level: 3, title: 'В библиотеке', turns: [
    turn(say('你经常来图书馆吗？', 'Nǐ jīngcháng lái túshūguǎn ma?', 'Ты часто приходишь в библиотеку?'), [
      say('我刚买了香蕉。', 'Wǒ gāng mǎi le xiāngjiāo.', 'Я только что купил бананы.'),
      say('经常来，我每个星期都来。', 'Jīngcháng lái, wǒ měi ge xīngqī dōu lái.', 'Часто, прихожу каждую неделю.'),
    ], 1, 'Скажи, как часто ты здесь бываешь.'),
    turn(say('你想借哪本书？', 'Nǐ xiǎng jiè nǎ běn shū?', 'Какую книгу ты хочешь взять?'), [
      say('我想借这本。', 'Wǒ xiǎng jiè zhè běn.', 'Хочу взять вот эту.'),
      say('我已经吃过饭了。', 'Wǒ yǐjīng chī guo fàn le.', 'Я уже поел.'),
    ], 0, 'Укажи на книгу, которую хочешь взять.'),
  ] },
  { id: 'weekend', level: 3, title: 'Планы на выходные', turns: [
    turn(say('你周末有什么打算？', 'Nǐ zhōumò yǒu shénme dǎsuàn?', 'Какие планы на выходные?'), [
      say('我打算去公园锻炼。', 'Wǒ dǎsuàn qù gōngyuán duànliàn.', 'Планирую потренироваться в парке.'),
      say('这条裤子太长了。', 'Zhè tiáo kùzi tài cháng le.', 'Эти брюки слишком длинные.'),
    ], 0, 'Расскажи, что планируешь делать.'),
    turn(say('我们一起去，好吗？', 'Wǒmen yìqǐ qù, hǎo ma?', 'Давай пойдём вместе?'), [
      say('地铁站在前面。', 'Dìtiězhàn zài qiánmiàn.', 'Станция метро впереди.'),
      say('好啊，我们一起去！', 'Hǎo a, wǒmen yìqǐ qù!', 'Конечно, пойдём вместе!'),
    ], 1, 'Согласись пойти вместе.'),
  ] },
]
