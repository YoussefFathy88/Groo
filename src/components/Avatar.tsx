import { Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { avatarSvg } from '@/data/avatars';
import { colorForName, initialOf } from '@/lib/profile';

type Props = { avatarKey?: string | null; name?: string | null; size?: number };

/** A user's avatar: the picked picture, or their initial on a color circle until they pick one. */
export function Avatar({ avatarKey, name, size = 48 }: Props) {
  const xml = avatarSvg(avatarKey);
  if (xml) {
    return (
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }}>
        <SvgXml xml={xml} width={size} height={size} />
      </View>
    );
  }
  return (
    <View
      className="items-center justify-center"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colorForName(name) }}
    >
      <Text
        className="font-extrabold text-white"
        style={{ fontSize: Math.round(size * 0.46), lineHeight: Math.round(size * 0.7) }}
      >
        {initialOf(name)}
      </Text>
    </View>
  );
}
