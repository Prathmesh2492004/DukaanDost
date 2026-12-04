export default function Empty({ cols = 1, children = "Nothing here yet." }) {
  return (
    <tr>
      <td colSpan={cols} className="text-center text-gray-500 py-10">{children}</td>
    </tr>
  );
}
