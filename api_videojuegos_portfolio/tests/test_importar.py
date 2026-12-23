import csv
import gzip
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

try:
    import importar_catalogo as ic
except ModuleNotFoundError:  # Ejecutado desde la raíz del repositorio.
    from ejercicios_api.api_videojuegos import importar_catalogo as ic


def juego(titulo, fecha="", anio="", **extra):
    registro = {campo: "" for campo in ic.FIELDS}
    registro.update(
        id=ic.slugify(titulo), titulo=titulo, plataforma="PS5",
        fecha_salida=fecha, anio_salida=anio or fecha[:4],
        estado="fecha_listada" if (anio or fecha) else "sin_fecha_confirmada",
        fuente_fecha=ic.LIST_URL,
    )
    registro.update(extra)
    return registro


class ImportadorTests(unittest.TestCase):
    """Combinación de los datos nuevos de Wikipedia con el catálogo guardado."""

    def setUp(self):
        self.parche = patch.object(ic, "CURATED_ADDITIONS", ())
        self.parche.start()

    def tearDown(self):
        self.parche.stop()

    def combinar(self, fuente, guardados):
        existentes = {ic.normalize(g["titulo"]): g for g in guardados}
        return {g["titulo"]: g for g in ic.merge_existing(fuente, existentes, "2026-12-23")}

    def test_una_fecha_retrasada_en_wikipedia_llega_al_catalogo(self):
        guardado = juego("Juego Retrasado", "2026-03-10", resumen="Mi resumen", puntuacion_metacritic_criticos="88")
        resultado = self.combinar([juego("Juego Retrasado", "2027-02-01")], [guardado])
        actualizado = resultado["Juego Retrasado"]
        self.assertEqual(actualizado["fecha_salida"], "2027-02-01")
        self.assertEqual(actualizado["anio_salida"], "2027")
        # Lo que no viene de Wikipedia se conserva.
        self.assertEqual(actualizado["resumen"], "Mi resumen")
        self.assertEqual(actualizado["puntuacion_metacritic_criticos"], "88")
        self.assertEqual(ic.REPORT["fechas"], [("Juego Retrasado", "2026-03-10", "2027-02-01")])

    def test_juegos_nuevos_se_anaden_y_se_informan(self):
        resultado = self.combinar([juego("Juego Nuevo", "2027-05-05")], [])
        self.assertIn("Juego Nuevo", resultado)
        self.assertEqual(ic.REPORT["nuevos"], ["Juego Nuevo"])

    def test_no_se_pierde_un_dia_concreto_por_solo_un_anio(self):
        guardado = juego("Con Dia", "2026-10-02")
        resultado = self.combinar([juego("Con Dia", anio="2026")], [guardado])
        self.assertEqual(resultado["Con Dia"]["fecha_salida"], "2026-10-02")

    def test_una_fecha_revisada_a_mano_no_se_sobrescribe(self):
        guardado = juego("Revisado", "2026-10-02", fuente_fecha="https://www.playstation.com/es-es/games/revisado/")
        resultado = self.combinar([juego("Revisado", "2026-11-20")], [guardado])
        self.assertEqual(resultado["Revisado"]["fecha_salida"], "2026-10-02")

    def test_los_juegos_que_desaparecen_de_wikipedia_se_conservan(self):
        resultado = self.combinar([], [juego("Solo En Wikidata", "2025-01-01", fuente_fecha="https://www.wikidata.org/wiki/Q1")])
        self.assertIn("Solo En Wikidata", resultado)

    def test_sin_cambios_no_se_reescribe_ningun_archivo(self):
        with tempfile.TemporaryDirectory() as carpeta, patch.object(ic, "DATA_DIR", Path(carpeta)):
            juegos = [juego("Antiguo", "2024-05-01"), juego("Futuro", "2027-01-01")]
            ic.write_archives([dict(g) for g in juegos])
            archivos = sorted(Path(carpeta).iterdir())
            self.assertEqual([a.name for a in archivos], ["videojuegos_2024.csv.gz", "videojuegos_2027.csv"])
            antes = {a.name: (a.read_bytes(), a.stat().st_mtime_ns) for a in archivos}
            ic.write_archives([dict(g) for g in juegos])
            despues = {a.name: (a.read_bytes(), a.stat().st_mtime_ns) for a in sorted(Path(carpeta).iterdir())}
            self.assertEqual(antes, despues)
            with gzip.open(Path(carpeta) / "videojuegos_2024.csv.gz", "rt", encoding="utf-8") as datos:
                self.assertEqual(next(csv.DictReader(datos))["titulo"], "Antiguo")

    def test_un_anio_que_se_queda_vacio_desaparece(self):
        with tempfile.TemporaryDirectory() as carpeta, patch.object(ic, "DATA_DIR", Path(carpeta)):
            ic.write_archives([juego("Se Mueve", "2026-05-01")])
            ic.write_archives([juego("Se Mueve", "2027-05-01")])
            self.assertEqual(sorted(a.name for a in Path(carpeta).iterdir()), ["videojuegos_2027.csv"])

    def test_la_ficha_curada_no_pisa_lo_guardado(self):
        curada = {"titulo": "Curado", "imagen_url": "https://i.3djuegos.com/vieja.jpg", "puntuacion_vandal": "8.5"}
        guardado = juego("Curado", "2025-02-28", imagen_url="https://images.igdb.com/nueva.jpg")
        with patch.object(ic, "CURATED_ADDITIONS", (curada,)):
            resultado = self.combinar([juego("Curado", "2025-02-28")], [guardado])
        self.assertEqual(resultado["Curado"]["imagen_url"], "https://images.igdb.com/nueva.jpg")
        self.assertEqual(resultado["Curado"]["puntuacion_vandal"], "8.5")  # rellena huecos

    def test_quita_las_llamadas_a_notas_del_titulo(self):
        html_fila = (
            '<table id="softwarelist"><tr><th>Star Wars: Battlefront Classic Collection [ c ]</th>'
            + "<td>Shooter</td><td>Aspyr</td><td>Disney</td><td>2024</td><td>2024</td><td>March 14, 2024</td></tr></table>"
        )
        registros = ic.records_from_html(html_fila)
        self.assertEqual(registros[0]["titulo"], "Star Wars: Battlefront Classic Collection")

    def test_el_resumen_lista_nuevos_y_fechas(self):
        self.combinar([juego("A", "2027-01-01"), juego("B", "2027-03-01")], [juego("B", "2026-12-01")])
        texto = ic.write_report(2)
        self.assertIn("Juegos nuevos: **1**", texto)
        self.assertIn("- B: 2026-12-01 → 2027-03-01", texto)


if __name__ == "__main__":
    unittest.main()
