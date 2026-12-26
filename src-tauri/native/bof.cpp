#include <algorithm>
#include <cstdio>
#include <ctime>
#include <libraw/libraw.h>
#include <memory>
#if defined(_WIN32)
#include <windows.h>
#endif

// One decoder per request. No global state, including when called by native
// workers.
struct Decoder {
  LibRaw raw;
  char date[32] = {};
  libraw_processed_image_t *rgb = nullptr;
  ~Decoder() {
    if (rgb)
      LibRaw::dcraw_clear_mem(rgb);
  }
};

extern "C" {
Decoder *bof_open(const char *path) {
  try {
    auto p = std::make_unique<Decoder>();
#if defined(_WIN32)
    int n = MultiByteToWideChar(CP_UTF8, 0, path, -1, nullptr, 0);
    std::unique_ptr<wchar_t[]> wide(new wchar_t[n]);
    if (!n || !MultiByteToWideChar(CP_UTF8, 0, path, -1, wide.get(), n) ||
        p->raw.open_file(wide.get()))
      return nullptr;
#else
    if (p->raw.open_file(path))
      return nullptr;
#endif
    auto stamp = p->raw.imgdata.other.timestamp;
    if (stamp > 0) {
      struct tm t = {};
#ifdef _WIN32
      localtime_s(&t, &stamp);
#else
      localtime_r(&stamp, &t);
#endif
      strftime(p->date, sizeof p->date, "%Y-%m-%d %H:%M:%S", &t);
    }
    return p.release();
  } catch (...) {
    return nullptr;
  }
}
void bof_close(Decoder *p) { delete p; }
const char *bof_text(Decoder *p, int key) {
  return key == 0 ? p->date : p->raw.imgdata.idata.model;
}
double bof_num(Decoder *p, int key) {
  auto &d = p->raw.imgdata;
  switch (key) {
  case 0:
    return d.sizes.width;
  case 1:
    return d.sizes.height;
  case 2:
    return d.other.iso_speed;
  case 3:
    return d.other.focal_len;
  case 4:
    return d.other.aperture;
  case 5:
    return d.other.shutter;
  case 6:
    switch (d.sizes.flip) {
    case 3:
      return 3;
    case 5:
      return 8;
    case 6:
      return 6;
    default:
      return 1;
    }
  case 7:
    return d.thumbnail.tlength;
  case 8:
    return p->rgb ? p->rgb->width : 0;
  case 9:
    return p->rgb ? p->rgb->height : 0;
  }
  return 0;
}
const void *bof_thumb(Decoder *p, int target) {
  try {
    auto &d = p->raw.imgdata;
    int best = -1, edge = 100000;
    if (target > 0) {
      for (int j = 0;
           j < d.thumbs_list.thumbcount && j < LIBRAW_THUMBNAIL_MAXCOUNT; j++) {
        auto &t = d.thumbs_list.thumblist[j];
        int size = std::max(t.twidth, t.theight);
        if (t.tformat == LIBRAW_INTERNAL_THUMBNAIL_JPEG && size >= target &&
            size < edge) {
          best = j;
          edge = size;
        }
      }
    }
    int e = best < 0 ? p->raw.unpack_thumb() : p->raw.unpack_thumb_ex(best);
    if (e || d.thumbnail.tformat != LIBRAW_THUMBNAIL_JPEG ||
        d.thumbnail.tlength < 8)
      return nullptr;
    return d.thumbnail.thumb;
  } catch (...) {
    return nullptr;
  }
}
const void *bof_linear(Decoder *p, int half) {
  try {
    auto &q = p->raw.imgdata.params;
    q.output_bps = 16;
    q.gamm[0] = 1.;
    q.gamm[1] = 1.;
    q.output_color = 1;
    q.use_camera_wb = 1;
    q.no_auto_bright = 1;
    q.half_size = half;
    q.user_qual = half ? 0 : 3;
    if (p->raw.unpack() || p->raw.dcraw_process())
      return nullptr;
    p->rgb = p->raw.dcraw_make_mem_image();
    auto r = p->rgb;
    return r && r->type == LIBRAW_IMAGE_BITMAP && r->colors == 3 &&
                   r->bits == 16 &&
                   (size_t)r->width * r->height * 6 <= r->data_size
               ? r->data
               : nullptr;
  } catch (...) {
    return nullptr;
  }
}
}
