import { Feather } from '@expo/vector-icons';
import { useState, type ComponentProps } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { colors } from '../../lib/theme';
import { form } from './form.styles';

/** Ô mật khẩu có nút mắt hiện/ẩn ngay trong ô */
export default function PasswordField({
  value,
  onChangeText,
  ...props
}: { value: string; onChangeText: (v: string) => void } & Omit<
  ComponentProps<typeof TextInput>,
  'value' | 'onChangeText' | 'secureTextEntry'
>) {
  const [show, setShow] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <View style={[form.field, focused && form.fieldFocus]}>
      <TextInput
        style={form.fieldInput}
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={!show}
        autoCapitalize="none"
        autoCorrect={false}
        placeholderTextColor={colors.text3}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        {...props}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
        onPress={() => setShow(v => !v)}
        hitSlop={4}
        style={form.eye}
      >
        <Feather name={show ? 'eye-off' : 'eye'} size={20} color={colors.text2} />
      </Pressable>
    </View>
  );
}
