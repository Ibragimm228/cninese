import type { FoundationLevel } from './types'

type Drill = { hanzi: string; pinyin: string; ru: string; words: string[]; spoken?: string }

export const pronunciation: Record<FoundationLevel, Drill[]> = {
  1: [
    { hanzi: '茶', pinyin: 'chá', ru: 'чай', words: ['茶'] },
    { hanzi: '中国', pinyin: 'zhōng guó', ru: 'Китай', words: ['中国'] },
    { hanzi: '喝茶', pinyin: 'hē chá', ru: 'пить чай', words: ['喝', '茶'] },
    { hanzi: '你好', pinyin: 'nǐ hǎo', spoken: 'ní hǎo', ru: 'привет', words: ['你', '好'] },
  ],
  2: [
    { hanzi: '面条', pinyin: 'miàn tiáo', ru: 'лапша', words: ['面条'] },
    { hanzi: '游泳', pinyin: 'yóu yǒng', ru: 'плавать', words: ['游泳'] },
    { hanzi: '踢足球', pinyin: 'tī zú qiú', ru: 'играть в футбол', words: ['踢足球'] },
    { hanzi: '准备考试', pinyin: 'zhǔn bèi kǎo shì', ru: 'готовиться к экзамену', words: ['准备', '考试'] },
  ],
  3: [
    { hanzi: '香蕉', pinyin: 'xiāng jiāo', ru: 'банан', words: ['香蕉'] },
    { hanzi: '锻炼身体', pinyin: 'duàn liàn shēn tǐ', ru: 'заниматься физическими упражнениями', words: ['锻炼', '身体'] },
    { hanzi: '完成作业', pinyin: 'wán chéng zuò yè', ru: 'закончить домашнее задание', words: ['完成', '作业'] },
    { hanzi: '经常去图书馆', pinyin: 'jīng cháng qù tú shū guǎn', ru: 'часто ходить в библиотеку', words: ['经常', '去', '图书馆'] },
  ],
}
