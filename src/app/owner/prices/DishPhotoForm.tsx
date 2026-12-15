import Image from "next/image";
type Props = {
  id: number;
  name: string;
  imageUrl: string | null;
};

export default function DishPhotoForm({ id, name, imageUrl }: Props) {
  return (
    <form
      action={`/api/dish-photos/${id}`}
      method="post"
      encType="multipart/form-data"
      style={{
        display: "grid",
        gap: 10,
        marginTop: 16,
        paddingTop: 16,
        borderTop: "1px solid #d8ded4",
      }}
    >
      <label htmlFor={`photo-${id}`} style={{ fontWeight: 600 }}>
        Dish photo
      </label>

      {imageUrl && (
        <Image unoptimized
          src={imageUrl}
          alt={name}
          width={160}
          height={110}
          style={{ objectFit: "cover", borderRadius: 8 }}
        />
      )}

      <input
        id={`photo-${id}`}
        name="photo"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-describedby={`photo-help-${id}`}
        required
        style={{ maxWidth: "100%", color: "#214c3e" }}
      />

      <small id={`photo-help-${id}`}>
        JPG, PNG or WebP · Up to 8 MB
      </small>

      <button
        type="submit"
        style={{
          minHeight: 44,
          padding: "10px 16px",
          borderRadius: 8,
          border: "1px solid #214c3e",
          background: "#fffdf8",
          color: "#214c3e",
          fontSize: 16,
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        Save photo
      </button>
    </form>
  );
}